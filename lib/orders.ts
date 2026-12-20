import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "./db";
import { checkoutDrafts, orderEvents, orders, products } from "./schema";
import { orderToView, shortIdSafe } from "./order-helpers";
import type { LogLevel, LogSide, Order } from "./types";

class OutOfStockError extends Error {
  constructor(public productName: string) {
    super(`out of stock: ${productName}`);
  }
}

export type PlaceOrderResult = {
  httpStatus: number;
  body: Record<string, unknown>;
};

function newOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RAD-${stamp}-${rand}`;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function log(
  tx: Tx,
  side: LogSide,
  level: LogLevel,
  msg: string,
  draftId: string,
  requestId: string,
): Promise<void> {
  await tx.insert(orderEvents).values({
    side,
    level,
    msg,
    draftId,
    requestId,
  });
}

/**
 * The single place an order can be created.
 *
 * The draft row is locked FOR UPDATE, so concurrent requests for the same
 * draft serialize: the first one creates the order, the rest see
 * status=completed and replay it. UNIQUE(orders.draft_id) is the second belt.
 */
export async function placeOrder(
  draftId: string,
  requestId: string,
): Promise<PlaceOrderResult> {
  const startedAt = Date.now();

  try {
    return await db.transaction(async (tx) => {
      const [draft] = await tx
        .select()
        .from(checkoutDrafts)
        .where(eq(checkoutDrafts.id, draftId))
        .for("update");

      const waitedMs = Date.now() - startedAt;
      const short = shortIdSafe(draftId);

      if (!draft) {
        await log(
          tx,
          "api",
          "error",
          `draft ${short} not found → 404`,
          draftId,
          requestId,
        );
        return { httpStatus: 404, body: { error: "draft_not_found" } };
      }

      await log(
        tx,
        "db",
        "info",
        `row lock acquired after ${waitedMs}ms (draft ${short})`,
        draftId,
        requestId,
      );

      if (draft.status === "completed") {
        const [existing] = await tx
          .select()
          .from(orders)
          .where(eq(orders.draftId, draftId))
          .limit(1);
        await log(
          tx,
          "api",
          "warn",
          `duplicate request → replaying existing order ${existing?.orderNumber ?? "?"}`,
          draftId,
          requestId,
        );
        return {
          httpStatus: 200,
          body: {
            order: existing ? orderToView(existing) : null,
            replayed: true,
          },
        };
      }

      if (draft.status === "cancelled") {
        await log(
          tx,
          "api",
          "error",
          "draft cancelled → 409",
          draftId,
          requestId,
        );
        return { httpStatus: 409, body: { error: "draft_cancelled" } };
      }

      if (
        draft.status === "expired" ||
        draft.expiresAt.getTime() <= Date.now()
      ) {
        await tx
          .update(checkoutDrafts)
          .set({ status: "expired" })
          .where(eq(checkoutDrafts.id, draftId));
        await log(
          tx,
          "api",
          "error",
          "draft expired → 410 (mint a new draft)",
          draftId,
          requestId,
        );
        return { httpStatus: 410, body: { error: "draft_expired" } };
      }

      await tx
        .update(checkoutDrafts)
        .set({ status: "processing" })
        .where(eq(checkoutDrafts.id, draftId));

      await log(
        tx,
        "api",
        "info",
        `submitting order for draft ${short} (${draft.amountCents} cents)`,
        draftId,
        requestId,
      );

      const orderNumber = newOrderNumber();
      const [inserted] = await tx
        .insert(orders)
        .values({
          draftId,
          orderNumber,
          amountCents: draft.amountCents,
        })
        .onConflictDoNothing({ target: orders.draftId })
        .returning();

      let order: typeof orders.$inferSelect | undefined = inserted;
      if (!order) {
        const [existing] = await tx
          .select()
          .from(orders)
          .where(eq(orders.draftId, draftId))
          .limit(1);
        order = existing;
        await log(
          tx,
          "db",
          "warn",
          `UNIQUE(draft_id) conflict → reusing order ${order?.orderNumber ?? "?"}`,
          draftId,
          requestId,
        );
      } else {
        await log(
          tx,
          "db",
          "info",
          `INSERT order ${order.orderNumber} ok`,
          draftId,
          requestId,
        );
      }

      if (!order) {
        throw new Error("order missing after conflict resolution");
      }

      for (const item of draft.cartSnapshot.items) {
        const [updated] = await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${item.qty}` })
          .where(
            and(
              eq(products.id, item.productId),
              gte(products.stock, item.qty),
            ),
          )
          .returning();
        if (!updated) throw new OutOfStockError(item.name);
        await log(
          tx,
          "db",
          "info",
          `stock ${updated.name}: ${updated.stock + item.qty} → ${updated.stock}`,
          draftId,
          requestId,
        );
      }

      await tx
        .update(checkoutDrafts)
        .set({
          status: "completed",
          orderId: order.id,
          completedAt: new Date(),
        })
        .where(eq(checkoutDrafts.id, draftId));

      const [count] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(orders);
      await log(
        tx,
        "db",
        "info",
        `orders in DB: ${count?.n ?? 0}`,
        draftId,
        requestId,
      );

      await log(
        tx,
        "api",
        "info",
        `201 order ${order.orderNumber} created`,
        draftId,
        requestId,
      );

      return {
        httpStatus: 201,
        body: { order: orderToView(order) as Order },
      };
    });
  } catch (error) {
    if (error instanceof OutOfStockError) {
      await db.insert(orderEvents).values({
        side: "api",
        level: "error",
        msg: `out of stock: ${error.productName} → 409 (transaction rolled back)`,
        draftId,
        requestId,
      });
      return { httpStatus: 409, body: { error: "out_of_stock" } };
    }
    throw error;
  }
}
