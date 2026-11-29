# 03 · Data: PostgreSQL and Redis

## PostgreSQL — the permanent record

### Migrations

The database structure lives in numbered SQL files in [server/migrations/](../server/migrations/), applied by [server/src/db/migrate.js](../server/src/db/migrate.js) (`npm run migrate`):

1. Creates a bookkeeping table `schema_migrations (name, applied_at)` if missing.
2. For each `.sql` file **not yet recorded there**, in name order: `BEGIN` → run the file → record its name → `COMMIT`. Any error → `ROLLBACK` (the whole file or nothing).
3. Running it again does nothing new — it is **idempotent**.

**Rule:** an applied migration is never edited. Changes go in a new file (`002`, `003`, …) using `ALTER TABLE`. That's how 002 added roles and 003 made `password_hash` optional — without losing data.

| File | What it does |
|---|---|
| `001_initial_schema.sql` | `users`, `events`, `orders`, `sold_tickets`, `processed_webhooks` |
| `002_auth.sql` | users get `role`, `password_changed_at`, lowercase-email check; new `sessions`, `refresh_tokens`, `password_reset_tokens` |
| `003_google_login.sql` | `password_hash` becomes optional; users get `email_verified_at`; new `user_identities`; new revoke reason `account_linked` |
| `005_waiting_room.sql` | events get `admission_per_second` (NULL = no waiting room) |
| `022_fare_limits.sql` | the highest fare per ticket as database rules: `events.price_paise ≤ 10,000,000` (₹1,00,000), `bus_trips.fare_paise` and `train_trip_classes.fare_paise ≤ 1,000,000` (₹10,000) |
| `021_trip_cancellation.sql` | `bus_trips` and `train_trips` get `cancel_reason` (≤ 500 characters; `cancelled_at` already existed); new refund reason `trip_cancelled` |
| `018_booking_payments.sql` | bus and train bookings get `passengers_at`, `payment_provider`, `provider_order_id` (UNIQUE), `payment_id` (UNIQUE), `paid_at`; `refunds.order_id` becomes optional, with `booking_kind` + `booking_id` (exactly one target: CHECK); new refund reasons `booking_cancelled`, `seats_unavailable`, `booking_not_payable` |
| `017_train.sql` | train booking ([24](24-train-booking.md)): `train_trips`, `train_trip_classes` (fare + berths per class), `train_bookings` (UNIQUE user + key, `pnr` UNIQUE, one held per trip and person), `train_booking_berths` (**unique (trip, berth) over active berths**) |
| `016_bus.sql` | bus booking ([23](23-bus-booking.md)): `bus_trips`, `bus_bookings` (UNIQUE user + idempotency key; one held per trip and person), `bus_booking_seats` (**unique (trip, seat) over active seats**: never two bookings on one seat) |
| `015_event_cancellation.sql` | events get `cancelled_at` (NULL = not cancelled) and `cancel_reason`; orders get the status `cancelled` |
| `014_audit_log.sql` | `admin_audit_log`: which admin (id + email, kept even if the account goes), action, target type + id, details (JSON), when. **Append-only**: a trigger refuses every UPDATE and DELETE |
| `013_refunds.sql` | `refunds`: order, payment (UNIQUE: one refund per payment), amount, reason, status pending/refunded, the provider's refund id, last error, attempts |
| `012_razorpay.sql` | orders get `provider_order_id` (the Razorpay order, unique): created once per order; webhooks find our order by it |
| `011_admin_notifications.sql` | `account_restrictions` get `acknowledged_at` / `acknowledged_by`: an automatic restriction is "new" for admins until one marks it as seen (hand-made ones start as seen) |
| `010_moderation.sql` | `account_restrictions` (user, kind suspended/banned, reason, evidence JSON, starts/ends — NULL = permanent, created_by NULL = automatic, lifted, overturned); support requests get the kind `appeal` |
| `009_support.sql` | `support_requests` (kind, event, extra tickets, status, decided by/at; one OPEN request per person + kind + event via a partial unique index), `support_messages` (from_admin, body 1–2,000), `purchase_limit_overrides` (event + user → extra 1–4: the raised limit) |
| `008_lucky_draw_results.sql` | `lottery_draws` (one per event: `seed`, `seed_hash`, `drawn_at`, `entrants`, `rounds_done`, `last_round_at`), `lottery_entries` (frozen entrants with their `draw_number`; PK event + user), `lottery_winners` (round, `pass_expires_at`; PK event + user = nobody wins twice) |
| `007_lucky_draw.sql` | events get `lottery_percent` (0–50), `lottery_tickets`, `lottery_draw_minutes`, `lottery_per_winner` (1–4), `lottery_closed_at`, and `CHECK lottery_tickets <= total_tickets`; orders get `pool` (`main` / `lottery`) |
| `006_lobby_window.sql` | events get `lobby_minutes` (default 15, `CHECK BETWEEN 1 AND 1440`): the waiting room opens that many minutes before the sale |
| `004_orders_payments.sql` | events get `price_paise` and `tickets_sold` (with `CHECK tickets_sold BETWEEN 0 AND total_tickets`); orders get `hold_id` (unique), `amount_paise`, `paid_at`, `failure_reason` |

### Tables

#### `users`
| Column | Type | Rules / meaning |
|---|---|---|
| `id` | BIGINT identity | primary key |
| `email` | TEXT | `NOT NULL`, `UNIQUE` (`users_email_key`), **must be lowercase** (`CHECK (email = lower(email))`) |
| `password_hash` | TEXT | argon2id hash; **NULL** for Google-only accounts. Never selected except by login |
| `role` | TEXT | `'user'` (default) or `'admin'` (`CHECK`) |
| `email_verified_at` | TIMESTAMPTZ | NULL = never proven. Set by Google sign-in or by using a password-reset link |
| `password_changed_at` | TIMESTAMPTZ | updated by password reset |
| `created_at` | TIMESTAMPTZ | default `now()` |

#### `sessions` — one row per signed-in device
| Column | Meaning |
|---|---|
| `id` UUID | random (unguessable); travels inside access tokens as `sid` |
| `user_id` | → `users`, `ON DELETE CASCADE` |
| `user_agent`, `ip` | for the "where am I signed in" list (user agent capped at 500 chars) |
| `created_at`, `last_used_at` | `last_used_at` updated on every refresh |
| `expires_at` | **absolute** limit: 30 days after login |
| `revoked_at`, `revoke_reason` | NULL = active. Reasons: `logout`, `logout_all`, `token_reuse`, `password_reset`, `admin`, `account_linked` |

Index: `sessions_active_user_id_idx ON (user_id) WHERE revoked_at IS NULL` — a **partial index**: only active sessions are indexed, because only those are looked up.

#### `refresh_tokens` — the rotation chain
| Column | Meaning |
|---|---|
| `id` | BIGINT |
| `session_id` | → `sessions`, cascade |
| `token_hash` | **SHA-256 of the token**, `UNIQUE`. The token itself is never stored |
| `expires_at` | min(now + 7 days, session's `expires_at`) |
| `used_at` | NULL = not yet rotated. Set atomically when used |
| `replaced_by` | → the next token in the chain (R1 → R2 → R3) |

#### `password_reset_tokens`
`user_id` (cascade), `token_hash` (SHA-256, unique), `expires_at` (15 minutes), `used_at` (single use; also set when a newer link is requested), `created_at`.

#### `user_identities` — external logins linked to a user
| Column | Meaning |
|---|---|
| `user_id` | → `users`, cascade |
| `provider` | `'google'` (`CHECK`, room for more) |
| `provider_user_id` | Google's `sub` — permanent, unlike the email |
| `email`, `created_at`, `last_login_at` | for reference |
| constraints | `UNIQUE (provider, provider_user_id)`: one Google account → one user. `UNIQUE (user_id, provider)`: one user → at most one Google account |

#### `events`
`id`, `name`, `total_tickets` (`CHECK > 0`), `sale_starts_at`, `created_at`, **`price_paise`** (whole paise, ≥ 0 — never decimals for money), **`tickets_sold`** — the counter that hands out ticket numbers (`UPDATE … SET tickets_sold = tickets_sold + n RETURNING`, atomic under the row lock) with **`CHECK (tickets_sold BETWEEN 0 AND total_tickets)`**: the database itself refuses an oversell (the third safety net).

#### `orders` (used from Phase 2)
Added by 004: `hold_id` (**unique** — one order per hold), `amount_paise` (price × quantity, computed on the server), `paid_at`, `failure_reason`. Original columns:
`user_id`, `event_id`, `quantity` (`> 0`), `status` (`pending` → `paid` | `failed` | `expired` | `cancelled` — the event was cancelled, migration 015), `idempotency_key` with `UNIQUE (user_id, idempotency_key)` (a retried request can't create a second order), `payment_id`, `expires_at`, `created_at`, `updated_at`. Indexes on `user_id` and `(event_id, status)`.

#### `sold_tickets` (used from Phase 2)
`event_id`, `ticket_number` (`> 0`), `order_id`, with **`UNIQUE (event_id, ticket_number)` — the safety net of the whole project**: even if every other layer failed, the database refuses to sell ticket #7 of an event twice. Used today to rebuild Redis stock (`total − sold`).

#### `processed_webhooks` (used from Phase 2)
`webhook_id` (primary key), `provider`, `received_at` — every handled payment webhook is recorded with `INSERT … ON CONFLICT DO NOTHING` inside the payment transaction; a repeat delivery inserts nothing and is ignored (idempotency).

### Patterns used with PostgreSQL

| Pattern | Where | Why |
|---|---|---|
| **Connection pool** (max 10) | [config/db.js](../server/src/config/db.js) | Opening a connection is slow; borrowing one is fast. Extra queries wait in line (backpressure) |
| **`withTransaction(fn)`** | config/db.js | `BEGIN` / `COMMIT` / `ROLLBACK` / release on one borrowed connection. Throwing inside → rolled back |
| **Let the constraint decide** | register, Google linking | `INSERT` and catch error `23505` (unique violation) instead of "check first" — a check-then-insert is a race |
| **`UPDATE … WHERE … RETURNING`** | refresh rotation, reset links | Check-and-act in ONE statement. Postgres locks the row; concurrent requests re-check the `WHERE` and lose |
| **`SELECT … FOR UPDATE`** | admin role changes, Google linking | Lock rows until commit so a count/decision can't change underneath |
| **Lock in a fixed order** (`ORDER BY id FOR UPDATE`) | admin "last admin" rule | Two transactions locking the same rows in different orders could deadlock |
| **Slow work outside transactions** | password reset (argon2 before `BEGIN`) | A transaction holds a connection and row locks until it ends |
| **Return vs throw inside a transaction** | refresh reuse (return → keep the revocation) vs reset "password = email" (throw → undo the claim) | Decide whether the writes should survive the error |
| **Explicit column lists** | every repository | `SELECT *` could leak a sensitive column added later |
| **`$1` placeholders** | every query | Values travel separately from SQL text: no SQL injection |
| **Window function** `count(*) OVER ()` | admin user list | One query returns the page **and** the total |

---

## Redis — the fast working memory

Redis runs every command one at a time, so **one command is atomic**. Several steps that must happen together are put in a **Lua script**, which Redis also runs as one uninterruptible step.

### Every key

| Key | Type | Content | Expires | Written by |
|---|---|---|---|---|
| `event:<eventId>:stock` | string (number) | tickets available | never | event creation; holds (−); releases (+); rebuilt from Postgres if missing |
| `hold:<holdId>` | hash | `userId`, `eventId`, `quantity`, `createdAt`, `expiresAt` (ms, Redis clock) | **never on purpose** — released explicitly (see [07](07-tickets-and-holds.md)) | `create-hold.lua` / `release-hold.lua` |
| `event:<eventId>:user:<userId>:hold` | string | that user's hold id for that event | never (deleted on release) | the same scripts |
| `wr:streams:<userId>` | integer | how many live queue streams that user has open (Phase 5c, at most 3) | 15 min (safety net if a server crashes; deleted at 0) | `stream-open.lua` / `stream-close.lua` |
| `event:<eventId>:lottery-stock` | integer | the lucky draw's own tickets ([16](16-lucky-draw.md)) | never | `create-hold.lua` (winners), `release-hold.lua` |
| `event:<eventId>:lottery-closed` | string | exists once the draw is over: lucky tickets then return to the normal stock | never | the draw's close step |
| `bot:score:<userId>` · `bot:signals:<userId>` · `bot:flagged:<userId>` | integer · hash · string | bot-strike suspicion score, the signal counts (evidence), "already struck in this window" | 10 min from the first signal | `add-signal.lua` ([18](18-bot-strikes.md)) |
| `wr:<eventId>:entrants` | set | the lucky draw's entrants: everyone who joined that waiting room (frozen into `lottery_entries` at the draw) | never (room cleanup) | `join-queue.lua` |
| `wr:<eventId>:lucky:<userId>` | string with TTL | a lucky-draw winner's pass | 10 min | the draw |
| `event:<eventId>:user:<userId>:bought` | integer | tickets that user has PAID for at that event (Phase 5b purchase cap; rebuilt from paid orders if missing) | never | `consume-hold.lua` (+quantity), `addBought` for late payments; read by `create-hold.lua` |
| `holds:by-expiry` | sorted set | member = hold id, score = `expiresAt` (ms): every hold by expiry time | never (entries removed with their hold) | the hold Lua scripts (ZADD on create, ZREM on release/consume, atomically); `indexAllHolds()` at worker start |
| `bull:expirations:*` | BullMQ's own keys | the job queue: delayed, waiting, active, completed, failed jobs, the sweep schedule | per job settings | BullMQ ([jobs/](../server/src/jobs/)) |
| `wr:<eventId>:queue` · `wr:<eventId>:seq` · `wr:<eventId>:pass:<userId>` · `wr:active` | sorted set · counter · string · set | the waiting room: line by arrival number, the arrival counter, admission passes, rooms with people waiting | passes: `ADMISSION_PASS_SECONDS` (600) | [waiting-room/](../server/src/modules/waiting-room/) — see [14](14-waiting-room.md) |
| `session:revoked:<sessionId>` | string `"1"` | "this session is over" | **15 min** (an access token's lifetime) | [revocation.js](../server/src/modules/auth/revocation.js) |
| `oauth:tx:<sha256(txId)>` | string (JSON) | `state`, `nonce`, `codeVerifier` of a Google sign-in in progress | **10 min**; read-and-deleted with `GETDEL` | [oauth-transactions.js](../server/src/modules/auth/oauth-transactions.js) |
| `ratelimit:<name>:<sha256(id)>` | string (number) | hits in the current window | the window (60 s – 1 h) | [rateLimiter.js](../server/src/lib/rateLimiter.js) + `fixed-window.lua` |
| `event:demo:stock` | string | the Phase 1 demo's counter | deleted at the end of the demo | `scripts/race-demo.js` |

Emails and IPs never appear in keys — they are SHA-256 hashed.

### The Lua scripts

| Script | Steps done atomically |
|---|---|
| [hold-stock.lua](../server/src/modules/reservation/lua/hold-stock.lua) (Phase 1 demo) | read stock → enough? → subtract |
| [create-hold.lua](../server/src/modules/reservation/lua/create-hold.lua) | read Redis time → stock exists? → user has an **active** hold? (refuse) / **expired** hold? (release it) → enough tickets? → subtract, write hold, link user |
| [release-hold.lua](../server/src/modules/reservation/lua/release-hold.lua) | hold exists? → owner check → give tickets back → delete hold → unlink user (only if the link still points at it) |
| [consume-hold.lua](../server/src/modules/reservation/lua/consume-hold.lua) | the hold was PAID for → delete it WITHOUT returning its tickets (they're sold) → unlink the user |
| [fixed-window.lua](../server/src/lib/lua/fixed-window.lua) | `INCR` the counter → if it's the first hit, `EXPIRE` it → return count and time left |

### When to use a Redis expiry (TTL) — and when not

| Key | TTL? | Reason |
|---|---|---|
| Revoked-session marker | ✅ 15 min | After 15 minutes every token of that session has expired anyway; nothing needs to happen when the key disappears |
| Sign-in attempt (OAuth) | ✅ 10 min | An abandoned attempt should simply vanish |
| Rate-limit counter | ✅ the window | That's what a window is |
| **Hold** | ❌ | If Redis silently deleted a hold, its tickets would never return to stock — nothing would remember how many to give back. **A TTL is right only when expiry needs no side effect.** |

### Persistence and loss

Redis runs with `--appendonly yes` (every write logged to disk), which reduces but does not remove the risk of losing recent data. The design never trusts Redis alone:

| If Redis loses its data | What happens |
|---|---|
| Event stock | rebuilt from PostgreSQL: `total − sold` (`SET … NX`, see [07](07-tickets-and-holds.md#rebuilding-stock-from-postgresql)) |
| Revoked-session markers | rebuilt from `sessions.revoked_at` (last 15 minutes) on startup and on every Redis reconnect |
| Holds | **lost** — their tickets come back on sale. Accepted: holds are temporary; paid tickets are in PostgreSQL |
| Rate-limit counters, sign-in attempts | lost; harmless |

## Saved travellers (migration 019, 2026-11-29)

| Column | Type | Notes |
|---|---|---|
| `id` | BIGINT identity | |
| `user_id` | BIGINT → users, ON DELETE CASCADE | whose traveller (private to that account) |
| `name` | TEXT, 2–60 characters | **unique per person, any letter case** (`saved_travellers_name_idx` on `(user_id, lower(name))`): saving a name again updates it |
| `age` | INTEGER 1–120 | |
| `gender` | TEXT female / male / other | |
| `created_at`, `last_used_at` | TIMESTAMPTZ | the list is most recently used first; at most 20 kept per person (the least recently used go) |

## Fare limits (migration 022, 2026-11-30)

The highest fare one ticket may have. One list, [server/src/lib/fareLimits.js](../server/src/lib/fareLimits.js), used by the API's checks; the same numbers are CHECK rules in the database, so no script or hand-written UPDATE can store more (error `23514`). A test compares the rules with the list.

| Kind | Most per ticket | In the database |
|---|---|---|
| Event | ₹1,00,000 | `events_price_paise_max` |
| Flight | ₹50,000 | (no table yet: flights can't be booked) |
| Movie | ₹10,000 | (no table yet) |
| Train (every class) | ₹10,000 per berth | `train_trip_classes_fare_paise_max` |
| Bus | ₹10,000 per seat | `bus_trips_fare_paise_max` |

## Cancelling a trip (migration 021, 2026-11-30)

An admin cancels a bus trip or a train: the trip row gets `cancelled_at` + `cancel_reason` (why, 3–500 characters, checked by the API; the column allows ≤ 500), its held/confirmed bookings become `cancelled` with their seats/berths freed (`active = false`), and each **paid** booking gets a `refunds` row with the reason `trip_cancelled` (`booking_kind` + `booking_id`). Nothing is deleted: the list's "Cancelled" tab and the trip page read these columns. See [20](20-admin-side.md#trips-bus-and-train).

## Bus layout (migration 020, 2026-11-29)

`bus_trips` gets `berth_type` (`seater` | `sleeper`, default seater) and `decks` (1 | 2, default 1). With two decks the seat labels carry the deck: `L1A…` (lower) then `U1A…` (upper); one deck keeps `1A…`. At most 90 places per bus, both decks together (checked by the API; the table's existing `cardinality(seat_labels) ≤ 90` check backs it).
