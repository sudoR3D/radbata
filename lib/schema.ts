import {
  bigserial,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { CartSnapshot } from "./types";

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  stock: integer("stock").notNull().default(0),
});

export const checkoutDrafts = pgTable(
  "checkout_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fingerprint: text("fingerprint").notNull(),
    cartSnapshot: jsonb("cart_snapshot").$type<CartSnapshot>().notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull().default("open"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    orderId: uuid("order_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("checkout_drafts_fingerprint_status_idx").on(
      t.fingerprint,
      t.status,
    ),
    check(
      "checkout_drafts_status_check",
      sql`${t.status} in ('open','processing','completed','cancelled','expired')`,
    ),
  ],
);

export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  draftId: uuid("draft_id")
    .notNull()
    .unique()
    .references(() => checkoutDrafts.id),
  orderNumber: text("order_number").notNull().unique(),
  amountCents: integer("amount_cents").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    side: text("side").notNull(),
    level: text("level").notNull(),
    msg: text("msg").notNull(),
    draftId: uuid("draft_id"),
    requestId: text("request_id"),
  },
  (t) => [
    index("order_events_draft_id_idx").on(t.draftId, t.id),
    check("order_events_side_check", sql`${t.side} in ('web','api','db')`),
    check(
      "order_events_level_check",
      sql`${t.level} in ('info','warn','error')`,
    ),
  ],
);

export const demoSettings = pgTable("demo_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
