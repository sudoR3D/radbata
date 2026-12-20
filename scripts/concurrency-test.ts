import { eq, sql } from "drizzle-orm";
import { db } from "../lib/db";
import { orders, products } from "../lib/schema";
import { mintDraft, resetDemo } from "../lib/draft";
import { placeOrder } from "../lib/orders";

/**
 * Fires 10 concurrent order requests for the same draft and asserts that
 * exactly one order row exists and every response points at it.
 * Run with: npm run test:concurrency
 */
async function main() {
  await resetDemo();

  const [product] = await db.select().from(products).limit(1);
  if (!product) {
    throw new Error("no product: run `npm run db:seed` first");
  }

  const minted = await mintDraft([{ productId: product.id, qty: 1 }]);
  if (!minted.ok) throw new Error(`mint failed: ${minted.error}`);
  const draftId = minted.view.draftId;
  console.log("draft:", draftId);

  const results = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      placeOrder(draftId, `test-${index}`),
    ),
  );

  console.log(
    "http statuses:",
    results.map((result) => result.httpStatus).join(", "),
  );

  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(eq(orders.draftId, draftId));

  const orderIds = new Set(
    results
      .map((result) => (result.body.order as { id?: string } | undefined)?.id)
      .filter(Boolean),
  );

  if (count.n !== 1) {
    throw new Error(`expected 1 order, found ${count.n}`);
  }
  if (orderIds.size !== 1) {
    throw new Error(`responses point at ${orderIds.size} different orders`);
  }

  const replay = await placeOrder(draftId, "replay");
  if (replay.httpStatus !== 200) {
    throw new Error(`replay expected 200, got ${replay.httpStatus}`);
  }

  console.log(
    `PASS: 10 concurrent requests → 1 order (${[...orderIds][0]}), replay → 200`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("FAIL:", error);
  process.exit(1);
});
