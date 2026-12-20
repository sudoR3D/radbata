# Five-minute demo script

Open the deployed link (or `http://localhost:3000`) in one browser window.

## 0. Setup (20s)

- Point at the left: the storefront is deliberately a mobile view, 390px.
- Point at the right: the console with the live trace.
- Press **Reset demo** so counters start at zero.
- Say the one-liner: *"The button is disabled, but that is cosmetic. The real
  guard is in the database."*

## 1. Double click (30s)

- Click **Double click**.
- Expected: one `[api] INSERT order … ok` / `201 … created`, then
  `[api] duplicate request → replaying existing order`.
- Expected counters: `orders in DB: 1`.

## 2. Slow network + burst (45s)

- Click **Slow network** (3s), then **Burst ×5**.
- Expected: five `[web] POST /api/orders` lines, one `INSERT`, four
  `replaying existing order`, lock waits increasing (`5 → 10 → 22 → … ms`).
- Point at the increasing lock wait: *"they are literally queueing on one row."*

## 3. Replay from the terminal (20s)

- Type `replay` in the command line.
- Expected: `200 replayed`, same order number. *"This is what curl would do."*

## 4. Refresh mid-flight (45s)

- Click **Slow network** if it is off, click **Buy now** (new intent after
  **Order again** if needed), then **Reload page** immediately.
- Expected after reload: `storage: local · found draft … → GET status`, then
  either the confirmation or the resumed draft. No second order.

## 5. Two tabs (30s)

- Duplicate the tab (or open a second one), click in both.
- Expected: both show the same order number; the other tab logs
  `[broadcast] another tab completed …`.
- Explain: one browser = one draft, because the draft lives in `localStorage`,
  not per tab.

## 6. Expiry is a new intent (30s)

- Click **Expire draft**, then **Buy now**.
- Expected: `410 draft expired`, the stored draft is cleared, a new draft is
  minted, and a **second order is allowed**.
- Say the boundary out loud: *"Idempotency protects one intent. A new intent is
  a new purchase."*
- Toggle **Window guard** off/on and buy again to show the recent-purchase
  window reusing the order when it is on.

## 7. Storage contrast (30s)

- Switch **Storage: session**, open two tabs, order in both.
- Expected: two drafts, two orders. *"This is what per-tab storage costs you."*
- Switch back to `local`.

## 8. Close (20s)

- Point at `UNIQUE(orders.draft_id)` in the schema or in the "Why it can't
  double" card.
- Final line: *"UI, browser, server, database. Only the last two are
  guarantees."*

## If something goes wrong

- No SSE lines: check the connection pill, reload, and confirm the server is up.
- Counters look stale: the stats strip refreshes after each order; a reload
  re-reads them.
- A previous run left data: **Reset demo**.
