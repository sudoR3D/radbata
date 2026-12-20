# Where a double order can happen, and what stops it

A matrix of every realistic failure mode, the defense that covers it, and how
to reproduce it in the demo. "Residual risk" is stated honestly.

| # | Scenario | How it happens | Defense | Reproduce | Residual risk |
|---|---|---|---|---|---|
| 1 | Double click | user taps twice before the UI reacts | button disabled + draft row lock + unique key | **Double click** | none |
| 2 | Click spam / burst | many concurrent requests, same draft | `FOR UPDATE` serializes, retries replay | **Burst ×5** | none |
| 3 | Slow network retry | user clicks again while the first request is pending | same draft id, same transaction | **Slow network** then click | none |
| 4 | Timeout after commit | client gives up, server actually committed | retry finds `completed`, replays | `delay 3000` + **Replay** | none |
| 5 | Refresh mid-flight | page reloads while the request is in flight | draft id in `localStorage`, status resolved via `GET` | **Slow network**, click, **Reload page** | none |
| 6 | Refresh after success | user reloads the confirmation page | stored draft resolves to `completed`, no resubmit | order, then reload | none |
| 7 | Two tabs | same browser, both tabs click | `localStorage` shares one draft; `BroadcastChannel` syncs the result | open two tabs, click in both | none within one browser |
| 8 | curl replay | someone re-sends the exact request | `UNIQUE(orders.draft_id)` → existing order | `replay` command or curl | none |
| 9 | TTL expiry then click | old draft expired, user tries again | 410 → a **new** draft is minted | **Expire draft**, then buy | a second order is possible: new intent |
| 10 | Same cart, new draft | expiry, cleared storage, "order again" | recent-purchase window (2 min) reuses a recent order | toggle **Window guard** on/off and buy again | best-effort guard, not a lock |
| 11 | Two browsers / devices | separate storage, separate drafts | out of scope | open two browsers | **not solved**; needs account-owned drafts |
| 12 | Oversell | two drafts race for the last item | conditional `stock = stock - qty WHERE stock >= qty` inside the transaction | set stock 1, two drafts, buy both | none |

## The honest line

Idempotency dedupes **retries of the same intent**. It cannot know that a
*new* intent is "the same purchase" — that needs a product decision (recent
window) or an account. The window guard is a UX guard, not a correctness
guarantee, and the docs say so.

## What the demo proves

Scenarios 1–8 and 12 all end with `orders in DB` unchanged for the same draft.
Scenario 9 ends with a second order **on purpose**, and the console shows the
new draft id so the difference is visible rather than hidden.
