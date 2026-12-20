# RADBata 👟

**One order. No matter what.**

A tiny order system (product page + order button + backend) where an order is
created **exactly once** no matter how fast you click, how slow the network is,
how often you refresh, or how many tabs you have open.

Built for the "double order" challenge: the customer clicked twice on a slow
connection and bought two pairs of shoes.

Live trace of both sides (frontend `[web]`, backend `[api]`, database `[db]`)
streams into a terminal panel on the page, so every defense is visible while it
happens.

---

## Stack

- Next.js (App Router) + TypeScript + React 19
- Neon Postgres (any Postgres works) + Drizzle ORM
- SSE for the live log stream
- `localStorage` + `BroadcastChannel` on the client
- Deploy target: Vercel + Neon

---

## Quick start

```bash
npm install

# Postgres: use your own, or a local container
docker run -d --name radbata-pg \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=radbata \
  -p 5432:5432 postgres:16-alpine

cp .env.example .env.local     # adjust DATABASE_URL if needed
npm run db:push               # create tables
npm run db:seed               # one shoe, stock 10
npm run dev                  # http://localhost:3000
```

Open `http://localhost:3000` (not `127.0.0.1`, so Next.js dev resources load
same-origin).

## The interface

- **Storefront** (left on desktop): mobile-first shop card at 390px, product
  media, real quantity stepper, sticky buy bar, order confirmation.
- **Console** (right on desktop): live SSE terminal with `web` / `api` / `db`
  filters, stats, grouped traffic/draft/config controls, and a command line
  with history.
- **Responsive**: split screen at ≥760px: the storefront keeps its 390px
  mobile layout and the console fills the remaining width. Below that, the
  console snaps to a bottom sheet: a peek bar shows the last event, tap to
  expand to 72vh, `Esc` or the scrim to close.
- **Product photo**: drop an image at `public/rad-runner.webp` (or `.jpg` /
  `.png`) and it replaces the typographic placeholder automatically (the page
  checks at render time).

---

## How one order is guaranteed

```text
click
  └─ [web] one draft id per browser (localStorage), reused on refresh & tabs
      └─ [web] button disabled while submitting        (cosmetic, bypassable)
          └─ [api] POST /api/orders { draftId }
              └─ [db] BEGIN; SELECT draft FOR UPDATE     (serializes requests)
                  ├─ status=completed → replay existing order (200)
                  ├─ expired          → 410, mint a new draft
                  └─ open             → INSERT order (UNIQUE draft_id)
                                        UPDATE stock
                                        draft → completed
                                        COMMIT (201)
```

Four layers, weakest to strongest:

| Layer | What it does | Can it be bypassed? |
|---|---|---|
| UI | disables the button, shows a spinner | yes — curl, another tab |
| Browser | one draft id per browser, persisted and shared | yes — cleared storage, another browser |
| Server | locks the draft row `FOR UPDATE` | no, while the transaction holds |
| Database | `UNIQUE(orders.draft_id)` | no |

The disabled button is UX. The unique constraint is the guarantee.

### Why a draft, not just an idempotency key?

The draft carries the cart snapshot, amount, status and expiry. That means:

- A refresh can **resume** the same intent instead of starting a new one.
- A retry after a request that actually succeeded can **replay** the order
  instead of creating a second one.
- A completed draft is **never deleted** (only expired ones are), so late
  retries still find it.

### The honest boundary

Idempotency dedupes **retries of the same intent**, not **new intents that look
the same**. If the draft expires and the user clicks again, that is a new intent
and a second order is possible. The optional **recent-purchase window** guard
(2 minutes, same cart) covers the common case; multi-browser/device is out of
scope (that needs account-owned drafts).

---

## Data model

| Table | Purpose |
|---|---|
| `products` | demo shoe + stock |
| `checkout_drafts` | short-lived intent: cart snapshot, fingerprint, status, `expires_at`, `order_id` |
| `orders` | permanent record, `UNIQUE(draft_id)` |
| `order_events` | shared log bus for the SSE terminal |
| `demo_settings` | judge controls (window guard toggle) |

---

## API

| Method | Path | Result |
|---|---|---|
| `POST` | `/api/checkout/draft` | mint or reuse a draft `{ cart }` |
| `GET` | `/api/checkout/draft/:id` | status + order (refresh path) |
| `PATCH` | `/api/checkout/draft/:id/cancel` | cancel the intent |
| `POST` | `/api/orders` | `{ draftId, delay? }` → 201 created / 200 replayed / 409 / 410 |
| `GET` | `/api/logs` | SSE stream of `order_events` |
| `GET` | `/api/stats` | orders, drafts, stock, guard |
| `POST` | `/api/demo/command` | judge commands (guarded by `DEMO_ENABLED`) |

---

## Judge controls

Buttons in the UI, or type in the terminal input:

```text
help                    list commands
delay 3000              add 3s latency to order requests
burst 5                 five concurrent requests with the same draft
replay                  re-send the same request (what curl does)
expire-draft            pretend the TTL ran out
cancel-draft            cancel the intent
toggle-window-guard     recent-purchase dedupe on/off
storage local|session   compare one-draft-per-browser vs per-tab
reset-demo              wipe drafts/orders/events, restore stock
clear-logs              clear the terminal view
order                   submit from the terminal
```

Also on the page: **Double click**, **Slow network**, **Burst ×5**, **Replay**,
**Expire draft**, **Cancel draft**, **Reload page**, **Window guard**,
**Storage**, **Reset demo**.

---

## What to try

1. **Double click** → one order, the rest replay.
2. **Slow network** (3s) then **Burst ×5** → watch the row lock queue
   (`row lock acquired after 5ms / 10ms / 22ms …`), one `201`, four `200`.
3. **Reload page** mid-flight → the draft comes back from storage, status is
   resolved from the server.
4. **Reload after success** → confirmation, no new request.
5. **Two tabs** → both show the same order (`BroadcastChannel`).
6. **Replay** (or curl with the same `draftId`) → `UNIQUE(draft_id)` conflict →
   existing order returned.
7. **Expire draft** then order → `410`, mint a new draft.
8. **Order again** → new intent, second order is *allowed* (and shown as such).
9. **Storage: session**, two tabs → two drafts, two orders. Why browser-scoped
   storage matters.

### curl replay

```bash
curl -X POST localhost:3000/api/orders \
  -H 'content-type: application/json' \
  -d '{"draftId":"<a completed draft id>"}'
# → 200 { "order": {...}, "replayed": true }
```

---

## Tests

```bash
npm run test:concurrency
# 10 concurrent placeOrder() calls for one draft
# → 1 order row, all responses point at it, replay returns 200
npm run typecheck
npm run build
```

---

## Deploy

1. Create a Neon Postgres database and copy the pooled connection string.
2. Import the repo into Vercel.
3. Set `DATABASE_URL`, `DRAFT_TTL_SECONDS=300`, `DEMO_ENABLED=true`.
4. Run `npm run db:push` and `npm run db:seed` against Neon.
5. Deploy.

On Vercel, serverless instances share nothing in memory. That is exactly why
the guard lives in Postgres and why the log stream reads from the database
instead of an in-memory buffer.

---

## Docs

| Doc | What it covers |
|---|---|
| [architecture](docs/architecture.md) | system, data model, the order transaction, serverless reasoning |
| [duplicate-order matrix](docs/duplicate-order-matrix.md) | every way a double order can happen, the defense, how to reproduce it |
| [console](docs/console.md) | how the live trace works, what each line means, what is real vs simulated |
| [demo script](docs/demo-script.md) | five-minute walkthrough for judges with expected output |

**What did the customer order in the post?** One pair of shoes (it became two).
