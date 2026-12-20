# The console

The right-hand panel is a live trace of both sides of the app, plus the
controls used to stress it. Nothing in it is staged for the video: every line
comes from an action that actually happened.

## Where the lines come from

```text
[web]  browser only        ShopPane / useCheckout → useLogStream.addLog
[api]  Next.js server      emitEvent() in route handlers, or inside the order transaction
[db]   Postgres work       logged from inside the transaction (lock wait, insert, stock, count)
```

Server events are written to the `order_events` table. The browser opens
`EventSource("/api/logs")`; the route polls the table every `LOG_POLL_MS`
(default 500 ms) and pushes new rows as SSE frames.

Why the database and not memory: on Vercel the SSE connection and the order
request can run in different instances. An in-memory buffer would show a trace
that misses half the story. `order_events` is the shared bus.

## Event shape

```json
{
  "id": 51,
  "ts": 1797713481422,
  "side": "db",
  "level": "info",
  "msg": "row lock acquired after 5ms (draft db73d62c…)",
  "draftId": "db73d62c-…",
  "requestId": "7f3a1c02"
}
```

`level` colors the message: `info` is default, `warn` amber, `error` red.

## Reading a trace

```text
[web] POST /api/orders { draft: db73d62c…, delay: 3000ms }   ← five of these for a burst
[db]  row lock acquired after 5ms  (draft db73d62c…)        ← first request wins the lock
[api] submitting order for draft db73d62c… (249900 cents)
[db]  INSERT order RAD-MXUW9UMT-SK9Q ok
[db]  stock RAD Runner 01: 9 → 8
[db]  orders in DB: 2
[api] 201 order RAD-MXUW9UMT-SK9Q created
[db]  row lock acquired after 10ms                          ← second request waited
[api] duplicate request → replaying existing order RAD-…    ← no second insert
```

The increasing lock wait (`5 → 10 → 22 → 59 → 95ms`) is the queue of concurrent
requests, and it is the clearest evidence that the serialization is real.

## Filters and actions

- `all / web / api / db` filters the visible lines by source.
- `auto-scroll` follows new lines; turn it off to read older ones.
- `clear` empties the view only; the database keeps the history.

## Terminal commands

| Command | What actually happens |
|---|---|
| `help` | lists commands |
| `order` | submits through the shop button logic |
| `replay` | re-sends `POST /api/orders` with the same draft |
| `burst <n>` | fires `n` concurrent requests with the same draft |
| `delay <ms>` | adds server-side latency to order requests |
| `expire-draft` | sets the draft's `expires_at` to the past |
| `cancel-draft` | marks the draft `cancelled` |
| `toggle-window-guard` | flips the recent-purchase window setting in Postgres |
| `storage local\|session` | switches which browser storage holds the draft |
| `reset-demo` | deletes drafts/orders/events, restores stock |
| `clear-logs` | clears the terminal view |

The buttons above the terminal map to the same actions.

## What is real and what is simulated

Real: HTTP requests, database transactions, row locks, unique constraints,
stock decrements, storage APIs, cross-tab broadcast, SSE.

Simulated on purpose: the storefront (one fictional shoe) and the artificial
latency (`delay`). The latency is a real `await sleep()` on the server, so the
race it creates is real too.

## Limits

- These are application events, not a packet capture or a full query log.
- `[web]` timestamps come from the browser clock, server lines from Postgres;
  on one machine they line up, across devices they can skew.
- A fresh SSE connection starts from "now" so old scenario runs do not flood
  the view; a reconnect resumes from `Last-Event-ID`.
- The stream is closed by the server after ~55 s (serverless limit) and
  `EventSource` reconnects automatically.
- `reset-demo` deletes rows without restarting the event sequence, so the live
  stream keeps working after a reset.
