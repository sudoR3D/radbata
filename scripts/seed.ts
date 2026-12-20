import { db } from "../lib/db";
import { products } from "../lib/schema";

async function main() {
  const existing = await db.select().from(products).limit(1);
  if (existing.length > 0) {
    console.log("product already seeded:", existing[0].name);
  } else {
    const [product] = await db
      .insert(products)
      .values({
        slug: "rad-runner-01",
        name: "RAD Runner 01",
        priceCents: 249900,
        stock: 10,
      })
      .returning();
    console.log("seeded product:", product.name, product.id);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
