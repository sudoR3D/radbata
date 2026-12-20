import { createHash } from "node:crypto";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import {
  checkoutDrafts,
  demoSettings,
  orders,
  products,
} from "./schema";
import type { CartItem, CartSnapshot, DraftView, Order, Stats } from "./types";
import { orderToView } from "./order-helpers";

export const DEFAULT_STOCK = 10;
export const WINDOW_GUARD_MS = 2 * 60 * 1000;

export function draftTtlSeconds(): number {
  const raw = Number(process.env.DRAFT_TTL_SECONDS ?? 300);
  return Number.isFinite(raw) && raw > 0 ? raw : 300;
}

export async function getSetting(key: string): Promise<string | null> {
  const [row] = await db
    .select()
    .from(demoSettings)
    .where(eq(demoSettings.key, key))
    .limit(1);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db
    .insert(demoSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: demoSettings.key, set: { value } });
}

export async function windowGuardEnabled(): Promise<boolean> {
  return (await getSetting("windowGuard")) !== "off";
}

export type MintResult =
  | { ok: true; view: DraftView }
  | { ok: false; status: number; error: string };

/**
 * Mint (or reuse) the checkout intent for a cart.
 *
 * The draft is server-minted and carries a cart snapshot. If a recent order
 * for the same cart exists and the window guard is on, the completed draft is
 * returned instead of creating a new intent.
 */
export async function mintDraft(
  cart: Array<{ productId: string; qty: number }>,
): Promise<MintResult> {
  if (!Array.isArray(cart) || cart.length === 0) {
    return { ok: false, status: 400, error: "empty_cart" };
  }

  const qtyById = new Map<string, number>();
  for (const line of cart) {
    const qty = Number(line?.qty);
    if (!line?.productId || !Number.isInteger(qty) || qty < 1 || qty > 10) {
      return { ok: false, status: 400, error: "invalid_cart_line" };
    }
    qtyById.set(line.productId, (qtyById.get(line.productId) ?? 0) + qty);
  }

  const rows = await db
    .select()
    .from(products)
    .where(inArray(products.id, [...qtyById.keys()]));

  if (rows.length !== qtyById.size) {
    return { ok: false, status: 400, error: "unknown_product" };
  }

  const items: CartItem[] = rows
    .map((p) => ({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      qty: qtyById.get(p.id) ?? 1,
      unitPriceCents: p.priceCents,
    }))
    .sort((a, b) => a.productId.localeCompare(b.productId));

  const totalCents = items.reduce(
    (sum, item) => sum + item.qty * item.unitPriceCents,
    0,
  );
  const snapshot: CartSnapshot = { items, totalCents };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(items.map((i) => [i.productId, i.qty])))
    .digest("hex");

  if (await windowGuardEnabled()) {
    const cutoff = new Date(Date.now() - WINDOW_GUARD_MS);
    const [recent] = await db
      .select({ draft: checkoutDrafts, order: orders })
      .from(orders)
      .innerJoin(checkoutDrafts, eq(orders.draftId, checkoutDrafts.id))
      .where(
        and(
          eq(checkoutDrafts.fingerprint, fingerprint),
          gt(orders.createdAt, cutoff),
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(1);

    if (recent) {
      return {
        ok: true,
        view: {
          draftId: recent.draft.id,
          status: "completed",
          expiresAt: recent.draft.expiresAt.toISOString(),
          fingerprint,
          order: orderToView(recent.order),
          reusedRecent: true,
        },
      };
    }
  }

  const expiresAt = new Date(Date.now() + draftTtlSeconds() * 1000);
  const [draft] = await db
    .insert(checkoutDrafts)
    .values({
      fingerprint,
      cartSnapshot: snapshot,
      amountCents: totalCents,
      expiresAt,
      status: "open",
    })
    .returning();

  return {
    ok: true,
    view: {
      draftId: draft.id,
      status: "open",
      expiresAt: draft.expiresAt.toISOString(),
      fingerprint,
    },
  };
}

export async function getDraftView(
  draftId: string,
): Promise<DraftView | null> {
  const [draft] = await db
    .select()
    .from(checkoutDrafts)
    .where(eq(checkoutDrafts.id, draftId))
    .limit(1);
  if (!draft) return null;

  let status = draft.status as DraftView["status"];
  if (
    (status === "open" || status === "processing") &&
    draft.expiresAt.getTime() <= Date.now()
  ) {
    await db
      .update(checkoutDrafts)
      .set({ status: "expired" })
      .where(eq(checkoutDrafts.id, draftId));
    status = "expired";
  }

  let order: Order | undefined;
  if (draft.orderId) {
    const [row] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, draft.orderId))
      .limit(1);
    if (row) order = orderToView(row);
  } else if (status === "completed") {
    const [row] = await db
      .select()
      .from(orders)
      .where(eq(orders.draftId, draftId))
      .limit(1);
    if (row) order = orderToView(row);
  }

  return {
    draftId: draft.id,
    status,
    expiresAt: draft.expiresAt.toISOString(),
    fingerprint: draft.fingerprint,
    order,
  };
}

export async function cancelDraft(
  draftId: string,
): Promise<{ ok: boolean; status: number; message: string }> {
  const [draft] = await db
    .select()
    .from(checkoutDrafts)
    .where(eq(checkoutDrafts.id, draftId))
    .limit(1);
  if (!draft) return { ok: false, status: 404, message: "draft not found" };
  if (draft.status === "completed") {
    return { ok: false, status: 409, message: "draft already completed" };
  }
  await db
    .update(checkoutDrafts)
    .set({ status: "cancelled" })
    .where(eq(checkoutDrafts.id, draftId));
  return { ok: true, status: 200, message: "draft cancelled" };
}

export async function expireDraft(
  draftId: string,
): Promise<{ ok: boolean; status: number; message: string }> {
  const [draft] = await db
    .select()
    .from(checkoutDrafts)
    .where(eq(checkoutDrafts.id, draftId))
    .limit(1);
  if (!draft) return { ok: false, status: 404, message: "draft not found" };
  if (draft.status === "completed") {
    return { ok: false, status: 409, message: "draft already completed" };
  }
  await db
    .update(checkoutDrafts)
    .set({ expiresAt: new Date(Date.now() - 1000), status: "expired" })
    .where(eq(checkoutDrafts.id, draftId));
  return { ok: true, status: 200, message: "draft expired" };
}

export async function getStats(): Promise<Stats> {
  const [orderCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders);
  const [draftCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(checkoutDrafts);
  const [product] = await db.select().from(products).limit(1);
  return {
    orders: orderCount?.n ?? 0,
    drafts: draftCount?.n ?? 0,
    stock: product?.stock ?? 0,
    guard: await windowGuardEnabled(),
  };
}

/** Judge-facing reset: wipe transactional data and restore the demo state. */
export async function resetDemo(): Promise<void> {
  // DELETE, not TRUNCATE ... RESTART IDENTITY: the SSE stream tracks the last
  // event id, and restarting the sequence would make it go silent.
  await db.execute(sql`DELETE FROM order_events`);
  await db.execute(sql`DELETE FROM orders`);
  await db.execute(sql`DELETE FROM checkout_drafts`);
  await db.execute(sql`UPDATE products SET stock = ${DEFAULT_STOCK}`);
  await db.execute(sql`DELETE FROM demo_settings`);
}
