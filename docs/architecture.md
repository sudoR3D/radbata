# Architecture

RADBata is a tiny order system where an order is created **exactly once** per
checkout intent, no matter how many times the customer clicks.

```text
┌──────────────────────────┐        ┌───────────────────────────┐        ┌──────────────────┐
│ Browser                  │        │ Next.js (Vercel)          │        │ Postgres (Neon)  │
│                          │        │                           │        │                  │
│ localStorage draft ──────┼── POST ▶ /api/checkout/draft ────────┼───────▶ checkout_drafts  │
│ BroadcastChannel         │        │                           │        │                  │
│                          │        │                           │        │                  │
│ Buy now button ──────────┼── POST ▶ /api/orders ─── BEGIN ──────┼───────▶ SELECT … FOR UPDATE
│                          │        │   lock draft row           │        │ INSERT order     │
│ EventSource ◀────────────┼── SSE ── /api/logs ◀── poll ─────────┼───────▶ order_events     │
└──────────────────────────┘        └───────────────────────────┘        └──────────────────┘
```

## Stack

- Next.js (App Router) + TypeScript + React 19
- Postgres (Neon in production, local container in development) + Drizzle ORM
- Server-Sent Events for the live trace
- `localStorage` + `BroadcastChannel` in the browser
- Deploy target: Vercel + Neon

## Data model

| Table | Purpose |
|---|---|
| `products` | the demo shoe and its stock |
| `checkout_drafts` | short-lived **intent**: cart snapshot, fingerprint, amount, status, `expires_at`, `order_id` |
| `orders` | permanent record; `UNIQUE(draft_id)` is the real guard |
| `order_events` | shared log bus consumed by the SSE stream |
| `demo_settings` | judge-facing toggles (recent-purchase window) |

A draft moves through `open → processing → completed`, or ends as `cancelled`
or `expired`. A **completed draft is never deleted** — a late retry must find it
and replay the same order. Only expired drafts are disposable.

## The order transaction

`POST /api/orders { draftId }` runs one transaction:

```text
BEGIN
  SELECT * FROM checkout_drafts WHERE id = $1 FOR UPDATE   -- serializes requests

  not found           → 404
  completed           → 200 { order, replayed: true }
  cancelled           → 409
  expires_at < now()  → mark expired, 410
  open / processing   → continue

  UPDATE draft SET status = 'processing'
  INSERT INTO orders (draft_id, order_number, amount_cents)
    ON CONFLICT (draft_id) DO NOTHING
  if no row inserted  → SELECT existing order, replay
  UPDATE products SET stock = stock - qty WHERE stock >= qty
  if no row updated   → rollback, 409 out of stock
  UPDATE draft SET status = 'completed', order_id = …
COMMIT
```

Two requests for the same draft cannot both create an order:

```text
request #1  locks the draft (open)   → insert → commit → 201
request #2  blocks on the row lock   → sees completed → 200 replay
request #3  blocks on the row lock   → sees completed → 200 replay
```

The row lock serializes; `UNIQUE(draft_id)` guarantees correctness even if the
lock logic regresses; `ON CONFLICT DO NOTHING` + re-select turns a race into a
replay instead of an error.

## The four layers

| Layer | What it does | Bypassable? |
|---|---|---|
| UI | disables the button, shows a spinner | yes — curl, another tab |
| Browser | one draft id per browser, persisted and shared | yes — cleared storage, another browser |
| Server | locks the draft row `FOR UPDATE` | no, while the transaction holds |
| Database | `UNIQUE(orders.draft_id)` | no |

The disabled button is UX. The unique constraint is the guarantee.

## Why a draft and not only an idempotency key

The draft carries the cart snapshot, amount, status and expiry, so:

- a refresh can **resume** the same intent instead of starting a new one;
- a retry after a request that actually succeeded can **replay** the order;
- a completed draft stays around for late retries.

## Serverless reality

On Vercel every request may run in a different instance. Therefore:

- no in-memory lock is trusted anywhere;
- the SSE stream reads `order_events` from Postgres, because an in-memory ring
  buffer would miss events written by another instance;
- the only shared truth is the database.

This is also why the demo works on a laptop and stays correct when deployed.

## Deliberate boundaries

- One browser = one draft. Multiple browsers/devices need account-owned
  drafts, which is a different problem.
- Idempotency dedupes retries of the **same intent**, not new intents that look
  the same. The optional recent-purchase window covers the common case.
- Payment provider webhooks are out of scope; the same draft/unique-key pattern
  would extend to them.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | local Postgres | connection string |
| `DRAFT_TTL_SECONDS` | `300` | draft lifetime |
| `LOG_POLL_MS` | `500` | SSE poll interval |
| `DEMO_ENABLED` | `true` | enables judge-facing demo commands |
