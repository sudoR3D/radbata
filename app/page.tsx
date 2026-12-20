import { existsSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { products } from "@/lib/schema";
import CheckoutApp from "@/components/CheckoutApp";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [product] = await db.select().from(products).limit(1);
  const imageCandidates = [
    "rad-runner.webp",
    "rad-runner.jpg",
    "rad-runner.png",
  ];
  const imageFile = imageCandidates.find((file) =>
    existsSync(path.join(process.cwd(), "public", file)),
  );

  return (
    <div className="app-shell">
      {product ? (
        <CheckoutApp
          product={{
            id: product.id,
            slug: product.slug,
            name: product.name,
            priceCents: product.priceCents,
            stock: product.stock,
          }}
          imageSrc={imageFile ? `/${imageFile}` : null}
        />
      ) : (
        <section className="empty-state">
          <h1>No product yet</h1>
          <p>
            Run <code>npm run db:push</code> and <code>npm run db:seed</code> to
            create the demo shoe.
          </p>
        </section>
      )}
    </div>
  );
}
