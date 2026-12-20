# 10 · Testing

```powershell
docker compose up -d     # the server tests use the real PostgreSQL and Redis
npm test                 # server (node:test) then client (Vitest)
```

Today: **452 server tests + 131 client tests**, plus an end-to-end run through the real pages (16 checks, below), all passing, none skipped.

## Their own database, and CI

**Tests never touch development data.** [server/.env.test](../server/.env.test) points them at the database `ticketing_test` (same PostgreSQL container) and at **Redis database 1** (development uses 0). Before every run, `npm test` runs [scripts/prepare-test-db.js](../server/scripts/prepare-test-db.js) (the `pretest` script): it creates the test database if needed and migrates it. It refuses any database whose name doesn't contain "test". Real outside services (Razorpay, Resend) are switched off in `.env.test` whatever `server/.env` says; their tests use fakes.

Why: while tests shared the development database, a real admin made the 3 "last admin" tests **skip**, 10,000 load-test users pushed a test's admin off a page, and interrupted runs left test users behind. Now: **0 skipped**.

Test files start 4 at a time; on a fresh database they'd all migrate at once. The migration runner takes a PostgreSQL **advisory lock**: one migrates, the others wait and find nothing to do (the same protects deployments with several servers starting together).

**CI:** [.github/workflows/test.yml](../.github/workflows/test.yml) runs on every push and pull request. A fresh Ubuntu machine gets PostgreSQL 16 and Redis 7 (service containers), runs `npm ci`, lint, **all tests** and the build. A JWT secret is made fresh for each run. The README's badge shows the latest result.

## How the server tests run

`npm test -w server` = `node --env-file-if-exists=.env --env-file-if-exists=.env.test --test --test-concurrency=4 --test-timeout=60000`

| Flag / file | Why |
|---|---|
| `--env-file .env` then `.env.test` | the last file wins: [.env.test](../server/.env.test) switches rate limits **off** for the suite (hundreds of requests from one IP would trip them). The rate-limit tests switch them back on for their own process |
| `--test` | Node's built-in runner; every `.js` file in `test/` is a test file, each in its **own process** |
| `--test-concurrency=4` | at most 4 files at once. All files in parallel made CPU-heavy argon2 + bursts delay new database connections past the 2-second timeout (a flaky failure, 1 in 4 runs) |
| `.env.test`: `JOBS_ENABLED=false` | the suite creates hundreds of holds; without a worker their delayed jobs would pile up in Redis. `jobs.test.js` switches jobs back on with its own queue prefix and deletes its queue at the end |
| `--test-timeout=60000` | a test that hangs (e.g. Docker stopped and ioredis retries forever) **fails** after 60 s instead of hanging the whole run |

## Isolation: tests leave no trace

- Every file uses a random run prefix (`test-login-3fa9…`) for emails, event names and Redis keys, and deletes exactly those at the end.
- Schema tests run inside `BEGIN … ROLLBACK`.
- Rate-limit tests use their own Redis key prefix.
- Tests run against their **own** database and Redis database (above), never the development data.

## Test helpers ([server/test-support/](../server/test-support/))

Kept outside `test/` because Node runs every file inside `test/` as a test.

| Helper | What it does |
|---|---|
| [cookies.js](../server/test-support/cookies.js) | read `Set-Cookie`, build `Cookie` headers, list flags (Node's `fetch` has no cookie jar) |
| [fake-google.js](../server/test-support/fake-google.js) | a fake OpenID provider: RSA keys, JWKS, codes, PKCE check, signed ID tokens |
| [admin-lock.js](../server/test-support/admin-lock.js) | a PostgreSQL **advisory lock** so the "last admin" tests run only when no other test file has admin users: files that create admins hold it shared, the last-admin tests take it exclusive. (Found when the dev database lost its own admin: the tests stopped skipping and then failed in the full parallel run, because another file's admin appeared mid-test. Alone, they passed.) |
| [fake-razorpay.js](../server/test-support/fake-razorpay.js) | a fake Razorpay: creates orders (checks Basic auth), produces the checkout window's signed answer, and signed webhook deliveries |
| [fake-turnstile.js](../server/test-support/fake-turnstile.js) | a fake Cloudflare `siteverify`: checks the secret, single-use `human-…` tokens, records every call, and can answer 500 or drop the connection |
| [users.js](../server/test-support/users.js) | creates hundreds of signed-in users fast (user + session rows + tokens signed by the real code) without 300 argon2 logins |
| [redis-cleanup.js](../server/test-support/redis-cleanup.js) | `deleteEventKeys(ids)`: removes a test's stock keys, holds, user links and expiry-index entries in one place (replaced 7 hand-written copies; one of them forgot hold keys and left hundreds of stale holds in the dev Redis) |
| [pooled-http.js](../server/test-support/pooled-http.js) | HTTP client with a connection pool. On Windows, 300 brand-new simultaneous connections to a local port get ~68 refused by the OS (measured; not affected by the server's backlog). A pool of 50 keep-alive connections gets all 300 requests through — still a real race |

## Server test files

| File | What it proves |
|---|---|
| `health.test.js` | health endpoint reports both databases |
| `foundations.test.js` | error format, validation (normalise, strip unknown fields), invalid JSON, 10 KB limit, no leaked internals, helmet headers |
| `schema.test.js` | the database refuses bad data: duplicate ticket, duplicate idempotency key, bad status/role, uppercase email, cascades |
| `stock.test.js` | Phase 1: 1,000 buyers × 100 tickets (5 rounds), mixed quantities (conservation, no false refusals), and **the naive version oversells** (proves the test can see a race) |
| `password.test.js` | argon2id settings, salts, Unicode normalisation, re-hash detection, common passwords, timing |
| `register.test.js` | normalisation, no hash leaked, duplicates (incl. 20 parallel), mass assignment, every validation error |
| `login.test.js` | token structure, identical errors, **timing** (unknown ≈ wrong password), re-hash, 8 forged/expired/tampered tokens, cookies only, secret checks at startup |
| `refresh.test.js` | cookie flags, hashes only, rotation chain, **10 parallel refreshes → 1 winner**, reuse revokes the session, expiry rules |
| `google.test.js` | the whole OIDC flow against the fake provider: state, single use, login CSRF, PKCE, 5 bad ID tokens, unverified email, the four linking cases |
| `sessions.test.js` | logout is instant (Redis), idempotent, logout-all, session list, IDOR, reuse kills access tokens, rebuild after Redis loses keys |
| `admin.test.js` | 401 vs 403, listing/paging, promotion at refresh, **instant demotion**, last admin, races (HTTP and 10-round service level), the `set-role` script |
| `csrf.test.js` | blocked and allowed headers, GET never blocked, the real attack |
| `rate-limit.test.js` | Lua counter atomicity + expiry, login limits (incl. 20 parallel guesses → 5), attacker locks only themselves out, every endpoint's limit, headers |
| `password-reset.test.js` | link in `#fragment`, identical answers, no waiting for email, newest link only, single use, race, expiry, rollback on "password = email", sessions revoked, Google-only users |
| `holds.test.js` | holds in Redis: rules, lazy expiry, idempotent release, owner check, 1,000-user race, mixed quantities, 50 clicks → 1 hold |
| `events.test.js` | admin creation, reading, validation, **stock rebuilt from PostgreSQL**, rebuild race (`SET NX`) |
| `orders.test.js` | hold → pending order, price from the database (body can't set it), **idempotency** (replay, 10 parallel same-key → 1 order, **30 rounds × 20 truly simultaneous same-key calls → always the same order, never `ORDER_EXISTS`**, other key → 409, key reuse → 422, missing key → 400), IDOR, expired hold, lazy order expiry, the `tickets_sold` CHECK |
| `payments.test.js` | pay → signed webhook → paid with ticket numbers; failed payment; the browser can't decide payment; wrong secret / tampered body → 401; duplicates (sequential and 10 at once); two deliveries for one order; amount mismatch; late payment (free → paid, sold out → refund); 20 simultaneous payments → numbers 1–20 |
| `jobs.test.js` | a real worker inside the test process, 1-second holds (`HOLD_SECONDS=1`), private queue prefix: the job is scheduled with retry/dead-letter settings; an **abandoned** hold is released with nobody looking; an unpaid order becomes `expired`; a paid hold is left alone; the job is idempotent (3 runs at once → tickets back once); a job that runs too early fails and changes nothing |
| `sweep.test.js` | the expiry index is maintained on create / release / pay and rebuilt by `indexAllHolds()`; the sweep releases an expired hold that never got a job, leaves running holds alone, expires an overdue order whose hold vanished, removes stale index entries, and two sweeps at once release each hold once |
| `admin-jobs.test.js` | admin-only (403/401); overview has counts for every state, ≥ 1 worker, the 60-s sweep schedule; **the dead-letter flow**: a job fails its only attempt → listed with its error → cause fixed → Retry → completed, tickets back; retry of an unknown job → 404, of a job that hasn't failed → 409 |
| `waiting-room.test.js` | no pass → 403; events without a room unchanged; arrival order and keeping your place on re-join; **300 simultaneous joins → positions 1–300**; N per tick in order; pass lasts 10 min and allows holding; the lobby (queue before the sale, no admission); **fairness under load** (300 people, 6 ticks, nobody overtakes); two admission runs at once never admit anyone twice; lobby window (too early → 409 `LOBBY_NOT_OPEN`, nobody added; per-event `lobbyMinutes`; schema 1–1440, default 15); **fair draw**: 200 joining the lobby one by one get places 1–200 unrelated to arrival order (rank correlation ≈ 0), admission follows the draw, newcomers after the sale queue behind the lobby, re-joining never re-draws; statuses carry `ticketsLeft` / `buyersLeft` / `chance` and follow the stock; **all held → admission pauses** and resumes when tickets come back; every ticket paid → `sold_out` for everyone |
| `waiting-room-stream.test.js` | reads the raw SSE stream: correct content type; first message = current status; position updates live as people ahead are admitted, then `admitted` and the stream ends; 401 / 409 as plain JSON; Phase 5c: 3 streams per user, the 4th → JSON 429 (not counted), closing a tab frees a slot, key deleted at 0, **10 tabs at once → exactly 3 streams**, an admitted stream gives its slot back; sold out for good → the stream says so and ends |
| `ticket-rate-limits.test.js` | Phase 5a, limits switched on with a private prefix: 11th hold → 429 + `Retry-After`, others on the same IP unaffected; **13 accounts × 10 holds from one IP at once → exactly 10 refused**; release, join, status, orders and payments limits; anonymous floods don't use anyone's budget |
| `purchase-limit.test.js` | Phase 5b: bought 4 → 1 more refused with `{ bought, limit }`; bought 2 → 3 refused without touching stock, 2 fine; per person and per event; failed payments don't count; `purchase` in my-hold; Redis loses the count → rebuilt from PostgreSQL; **two orders paid at once → exactly 4 tickets** |
| `bot-check.test.js` | Phase 5d against the fake Cloudflare: `/api/config` has the site key, not the secret; no / made-up / **replayed** token → 403; good token → 201 with secret, token and visitor IP sent; a typo doesn't use up the token; honeypot → 403, no account; Cloudflare 500 / dropped connection → allowed (fail open); wrong secret → refused; queue join needs a token; 401 before any Cloudflare call |
| `chance.test.js` | the waiting room's "what are my chances?" levels: exact boundaries (0.7 and 1.3 × buyers left), lobby shares, rounding, no estimate outside the line, `all_held` / `sold_out` for every status |
| `lucky-draw-pool.test.js` | the lucky draw's own pool: 20 % of 1,000 → 800 + 200; schema limits; the normal sale can't touch the draw's tickets; a winner holds from the lucky pool (limit per winner); released and expired lucky tickets return to the lucky pool, even when replaced by a normal hold; orders keep their pool; both pools rebuilt from PostgreSQL |
| `lucky-draw.test.js` | the draw: fingerprint public / seed secret before; nothing before the draw time; round 1 = exactly the lowest draw numbers, verifiable from the revealed seed; winners' lucky passes; two jobs at once → one round; round 2 waits a full round and picks the next numbers, nobody twice; people at the 4-ticket limit skipped; closing returns leftovers (and later releases) to the normal sale; empty draw; **chi-square fairness over 2,000 seeds**; someone admitted but still in the draw keeps the live stream and sees the win arrive |
| `support.test.js` | the support inbox: request + first message, validation, one open request per kind and event, IDOR → 404, admin-only → 403, the conversation, **approved +2 → limit 6 for holds and payments** (only that person and event), declined, decided once, **two admins at once → one wins**, questions closed not approved, deleting an event keeps the conversation |
| `bot-strikes.test.js` | Phase 5e with rate limits, the bot check and moderation on (private prefixes, fake Cloudflare): normal use → no signal; **a shared IP never gets anyone a signal**; a script → suspended 15 days with evidence; cleanup after a strike and booking blocked everywhere; restricted people can still sign in and use the support inbox; missing / fake tokens; second strike → banned; old or overturned strikes don't count; a suspension ends by itself; two strikes at once → one; appeals; admin restrict / lift; login returns the restriction |
| `short-cache.test.js` | the in-memory cache for hot data (Phase 6): **1,000 simultaneous misses → ONE query** (single-flight), reuse within the time limit, delete, failures not cached, off at 0 |
| `admin-console.test.js` | admins can't buy (hold, join, order, pay → 403) or send support requests; Manage events live numbers and statuses; editing before / after the sale; a lucky draw keeps its waiting room; admins only; bot-strike notifications with the email, hand-made restrictions not "new", mark as seen |
| `website.test.js` | the API serving the built website (Phase 7): pages → index.html, `/api` stays JSON (JSON 404), year-long caching of built files, the security policy |
| `mail.test.js` | real email against a fake Resend: the request it receives, a 500 makes delivery fail (so the job retries), `sendMail` queues a `send-email` job that isn't kept after delivery |
| `razorpay.test.js` | Razorpay test mode against a fake Razorpay: public key only, fake provider off, one Razorpay order for the exact amount, a valid signature pays (once), a forged signature or another order's payment → 400, the webhook alone pays, page + webhook at once → tickets once, a failed attempt keeps the order payable, webhook signature / duplicates / unknown orders, a wrong amount fails |
| `refunds.test.js` | money that bought no tickets goes back: recorded with the payment, refunded, emailed, shown in the order; one refund per payment; a wrong amount → the paid amount back; admin list and Retry |
| `audit.test.js` | the admin audit log: a role change (which admin, their email, whom, the role), creating + editing an event (the new event's id as the target), failed actions and reads NOT recorded, a set-role change recorded as "command line", **the database refuses UPDATE and DELETE**, admins read it (newest first, filter), normal users → 403 |
| `cancel-event.test.js` | cancelling an event: paid orders cancelled + refunded + emailed, unpaid ones ended, holds / orders / the queue → 409, the shop and admin show it; twice, unknown, short reason, no edits, admins only, audited; a payment for an order that slipped in → refunded; **8 payments racing the cancel (3 rounds)** → one refund each, nothing paid, no deadlock; the waiting room emptied |
| `booking-payments.test.js` | paying for bus and train bookings (fake provider): pay → the signed webhook confirms → receipt; passengers required; not yours → 404; free trips need no payment; a failed attempt keeps the hold; the same delivery twice → duplicate; a second payment → refunded; a wrong amount → refunded, still payable; **late payment**: seats free → confirmed, seats taken → expired + refunded; cancel a paid booking → refunded + email (bus and train); a train gets its PNR on payment; bad signature / unknown kind / unknown booking; **10 deliveries + a second payment at once → confirmed once, exactly one refund** |
| `train.test.js` | train booking: the search suggestions name the trains on each route (each once, soonest first; a cancelled trip left out); admins create trips with classes (bad input, audited); search by cities, date and class; berths allocated in order → confirm → a 10-digit PNR (twice: same PNR); not enough berths → how many left; class not offered; one hold per trip; key required; admins and guests refused; 10 identical retries → one booking; **30 people, 10 berths → exactly 10, all different**; **20 people, 2–3 each from 20 → no berth twice**; expiry; cancel; **the external provider → 503 / 501, never invented trains** |
| `bus.test.js` | the route suggestions list the operators; the seat map shows a woman or a man only for confirmed places (held, even with details but unpaid: nobody; never a name, age or email); two-deck sleeper buses (labels L…/U…, a berth on either deck held, at most 90 per bus, defaults seater/one deck); bus booking: admins create trips (seat map from rows × columns, bad input, audited); search by cities in any case and an Indian travel date; the seat map never shows who; hold → confirm with passengers → history; taken / unknown / repeated / too many seats; one hold per trip; key required; admins and guests refused; **10 identical retries at once → one booking**; **25 people, one seat → exactly one wins**; **30 people, overlapping pairs → no seat twice**; an expired hold frees its seats and can't be confirmed; cancel frees seats, twice → 409, after departure → 409 |
| `admin-overview.test.js` | the overview is admins only (401 / 403); every count is a number; the counts are real, checked inside one REPEATABLE READ transaction that is rolled back (other test files can't change what it sees): an upcoming bus trip counts, a departed or cancelled one doesn't; a new train and an open support request count |
| `trip-listing.test.js` | trips without a search (bus and train): no filters → 200, upcoming only, soonest first, ≤ 50 with a `more` flag; empty boxes are no filter; only a From → that city's trips of the next 30 days (departed, cancelled and later ones left out; searching that far day still finds it); only a To, only a date (all on that day in India); 51 trips → the soonest 50 and `more: true`; trains the same, and a class alone filters; with filters the old 400s stand (from = to, a past date, 1 letter). Each check uses a city of its own, so other files' trips never interfere |
| `fare-limits.test.js` | the highest fare per ticket: the list (event ₹1,00,000 · flight ₹50,000 · movie, train, bus ₹10,000); a bus at exactly ₹10,000 → 201, one paisa more → 400 with the message on `farePaise`; a train class over ₹10,000 (also the old ₹50,000) → 400 naming that class; an event over ₹1,00,000 → 400 when created and when its price is edited; the **database** refuses a bigger fare written by hand (`23514`) and allows exactly the limit; the database's numbers equal the list |
| `admin-trips.test.js` | admin trip management: customers get 403 (list, trip, cancel); the list and one trip have the right numbers (sold of all, active bookings, money kept) and every booking with its passengers; cancelling a bus trip needs a reason, cancels every booking, refunds the paid one (`trip_cancelled`), frees the seats, refuses new holds (`BUS_TRIP_CANCELLED`) and is audited; a departed trip → 409; cancelling a train refunds and frees the berths; **two admins at the same moment** → one 200, one 409, one refund; **holds racing the cancel** → no active booking left |
| `travellers.test.js` | saved travellers: signed out → 401; saved and listed most recently used first; the same name (any letter case) updates; the passenger rules (2–60 characters, age 1–120, female/male/other, 1–6 at a time; nothing half-saved); at most 20 kept, the least recently used go; private: nobody else sees or deletes them (404) |
| `india-date.test.js` | "today" is a day in India: just after midnight there it is already the next day (still yesterday in UTC); a date before it is past, today and later are fine |
| `http-client.test.js` | the shared client for outside services against a local HTTP server: 2xx/4xx returned (a 404 never retried), a slow service → 504 at the timeout (never hangs), a GET failing with 5xx retried until it works, a POST never retried (it may have booked) unless marked idempotent, 429 → 503, nothing listening → 502, HTML instead of JSON → 502 |
| `housekeeping.test.js` | the daily cleanup removes long-dead sessions (and their refresh tokens), stale reset links and old webhook records, and keeps living sessions, recently logged-out ones, fresh links and recent webhooks |
| `holds-http.test.js` | the holds API: every status code, IDOR, CSRF, lazy release on read, **300 users × 100 tickets over HTTP** |

## Client test files (Vitest)

| File | What it proves |
|---|---|
| `api/client.test.js` | refresh-and-retry, single shared refresh, 409 handling, session-over codes, retry only once, wrong password not refreshed, error parsing, `Retry-After` |
| `lib/format.test.js` | device names from real user-agent strings, "time ago" |
| `lib/serverClock.test.js` | countdowns correct with the device clock fast or slow; formatting |
| `api/admin.test.js` | "create event" sends every form field (it used to send only 3: price, waiting room, lobby and lucky draw were silently dropped) |
| `lib/verifyDraw.test.js` | the browser's draw check (Web Crypto) computes exactly what the server computes (node:crypto); a swapped seed or another person's number fails |
| `lib/transitionRun.test.js` | (with the real timing) the animation plays at least 1.3 s even when the data is already there, plays as long as the data takes, and gives way to "Still loading…" at 10 s (the page still opens when the data arrives) |
| `lib/home.test.js` | the home page shows real numbers only: live sales count only sales that are on, not cancelled, not sold out ("1 sale" / "2 sales"); no data or nothing on sale → a plain promise, never a number; upcoming trips add up the routes (unknown until loaded); % sold stays 0–100; an event always gets the same picture |
| `lib/seatMap.test.js` | a seat-map button says it in words: free, chosen, booked by a woman, booked by a man, booked (other), taken (held) |
| `lib/savedTravellers.test.js` | a saved traveller fills the first empty row; a full form is untouched; someone already in the form (any letter case) is no longer offered |
| `lib/supportRequests.test.js` | Help & requests: where a request stands (whose turn: "The organisers replied" / "Waiting for the organisers" / the outcome), its title (kind, extra tickets, event), the order (your turn first, then waiting, then finished; newest first) |
| `lib/myBookings.test.js` | My bookings: each booking lands in the right tab (confirmed and not departed → upcoming; departed confirmed → past; cancelled, expired, failed → cancelled; paid event orders → upcoming; unpaid `held`/`pending` holds excluded); the order (soonest trip first, then event tickets; past and cancelled newest first); what a card says (route, operator or train, seats or class + travellers + PNR, ticket numbers, status, View ticket / View event); refunds spelled out |
| `lib/citySuggestions.test.js` | the From / To suggestions: a city matches from the start of any word ("mum" → Navi Mumbai, not "une" → Pune); nothing typed → the routes, soonest first, each with its trains ("… +1 more"), "1 trip" / "3 trips"; "pun" → the routes leaving Pune; "deccan" / "1277" → the trains with their route and next day, soonest first; one letter → no train search; To only offers routes from the chosen From (an unknown From hides nothing); buses suggest their operators; all matching routes and services shown for From, To, and Bus (10+ cities) |
| `lib/upcomingTrips.test.js` | upcoming trips grouped by travel day in India: "Today", "Tomorrow", then `Thu 3 Dec`; midnight boundary in India vs UTC; empty list → no groups |
| `lib/bookingConfirmed.test.js` | dynamic confirmation modal props: known station/city codes + 3-letter fallback, train/bus props, `toEventConfirmedProps` (Event Ticket / Lucky Draw pill, `Order #id`, `#` ticket numbers, India date, quantity, formatted amount, edge fallbacks), and `didTransitionToPaid` (`pending → paid` guard) |
| `lib/splash.test.js` | slot-reel strip builder (`15` filler words + final category) and splash timing (`2.2 s` min, waits for `/auth/me`, `4.0 s` max cap, `skip()` ignored while loading and exits once `authReady`) |
| `lib/colorScheme.test.js` | light/dark theme preference: defaults to dark, reads valid `localStorage` values, toggles, and updates `document.documentElement.dataset.theme` |
| `lib/returnTo.test.js` | post-login return path: preserves internal paths + query strings, rejects external/protocol-relative/auth URLs, strips Google `/?login=…` callback params on `/` while preserving normal query strings, saves & clears Google OAuth return path |
| `lib/fareLimits.test.js` | the forms' copy of the fare limits equals the server's list (the test imports both); the hints read "Up to ₹1,00,000", "Up to ₹50,000", "Up to ₹10,000" |
| `lib/adminTrips.test.js` | a trip's title (the bus with its layout, or the train); before cancelling: how many bookings get cancelled, how many paid ones refunded, how much money |
| `lib/navigation.test.js` | who sees which shortcut: customers Home · Events · My bookings; the console's sections (Bus trips and Trains separate); admins Home · Events · Admin (no booking links); signed out browsing only; the account menu's items per role; the name before the @ |
| `lib/dismiss.test.js` | the phone menu and the theme picker close on Escape (not on other keys) and on a tap outside (not inside), and stop listening once closed |
| `api/botCheck.test.js` | the "are you a person?" token goes in `X-Turnstile-Token` (register and queue join); no header without a token; the honeypot field is sent only when filled |

## Responsive check ([e2e/responsive.mjs](../e2e/responsive.mjs))

`npm run check:responsive` (Windows, PowerShell; Docker and Google Chrome needed; `-- quick` for a 3-width run) starts a **separate test stack** ([e2e/run-test-stack.ps1](../e2e/run-test-stack.ps1): API :5099 on the test database, Vite :5199; your own `npm run dev` is never touched). It creates its own accounts and sample data, opens **every page** (31: customer, booking, admin, logged out, both Coming soon), and deletes everything afterwards.

| Widths | 320 small phone · 375 phone · 768 tablet (touch) · 1024 small laptop · 1280 laptop · 1920 desktop |
|---|---|
| Look | the one look (Premium travel) at every width |
| Measured on each page | the page scrolling sideways · content off screen · content cut off by a box that hides overflow (scroll boxes are fine) · text spilling out of its box · elements on top of each other (per line box, so wrapped text doesn't count) · on touch widths, tap targets under 44×44 px and inputs under 16 px (iPhones zoom in) · text under 12 px · stretched images · a floating button (🎨) covering a control even when scrolled to the end |
| The phone menu | ☰ opens it, every link is on screen, and Escape, a tap outside, and choosing a link each close it; its Account group has Account & devices, Help & requests and Log out |
| Saved travellers (1280) | passengers given with "Remember" ticked (it is by default); the next booking offers them as chips; a tap fills the form right and the chip disappears; the account page lists them |
| The admin console (1280) | an admin opening Home, Events, an event, Trains, a bus seat map, My bookings or Help lands on /admin; the console has its sidebar, no customer navbar and no booking parts; the account page still opens |
| The From / To suggestions (320 and 1280) | on a small phone: typing "deccan" suggests 12123 Deccan Queen; the list stays on screen, every suggestion is at least 44 px tall, the box says it is open (`aria-expanded`); ↓ to the train and Enter fills From and To and closes the list. On a laptop: typing the city suggests its route and names the train; Escape closes; a tap outside closes; clicking the route fills From and To |
| Cancelling a trip (1280) | the admin opens an upcoming bus trip, writes a reason, presses Cancel (the confirm is answered yes): the page shows the **Cancelled** pill and the reason, and the cancel form is gone. The admin pages are now Bus trips, Trains, their add forms (`?add=1`) and one trip of each (38 pages in all) |
| Back links (1280) | the bus seat page, the bus and the train booking page, opened directly (no browser history): the back link goes to exactly that trip's results address, and following it shows the trip |
| The account menu (1280) | opens a panel that stays on screen, says who is signed in, has My bookings, Account & devices, Help & requests and Log out; Escape closes it and puts the focus back on the button; a tap outside closes it |
| Login return (1280) | clears cookies and visits `/book/train?from=…&to=…&date=…` while signed out: verifies redirect to `/login`, logs in as a customer, and verifies returning to the exact `/book/train?…` URL with `.trip-card` rendered |
| Output (git-ignored) | `e2e/.out/responsive/report.md` (problems grouped by kind, with the pages and widths), `report.json`, `board.html` (screenshots: one row per page, one column per width) |

Exit code 1 when a problem is found. Not counted: text deliberately shortened with "…" (listed for information), the honeypot field (hidden from people on purpose), anything decorative (`aria-hidden`, the animation scenes, loading placeholders), and the inside of a closed `<details>`. Those last two were false alarms in the first run, so the checker was taught to skip them.

**The first full run (2026-11-28, before any fix): 558 page views, 221 problems, from six causes:**

| Cause | Problems | Where |
|---|---|---|
| The admin area is ~1,000 px wide under 860 px: the sidebar becomes a row of tabs, and its grid column grows to fit the whole row | 102 off screen + sideways scroll | all 9 admin pages at 320, 375 and 768 (blank at 768) |
| Tap targets under 44 px | 112 | ☰ 40×40, the brand link, footer links (22 px tall), "← back" and text-style buttons (21–25 px), bus seats 42×38, small buttons (36 px), selects (43 px) |
| The phone menu does not close on Escape or a tap outside | 2 | every page |
| The "confirmed" stamp on the ticket is cut off | 1 | bus ticket at 320 |
| "Coming soon" badges at 10.9 px | 2 | home page, every width |
| *(no problem)* inputs are already 16 px, and the customer pages never scroll sideways | | |

**After step 2 (the shell and touch basics, docs/08 "Responsive layout"): 221 → 39 problems.** All of the admin overflow, the menu and the general tap-target problems are gone. Left, all page-specific (step 3): the bus seats (42×38) and the swap button (41×42); the admin trips form 16 px too wide at 320; the ticket's "confirmed" stamp cut off at 320; a very long city name spilling out of the seat page's title at 320; the "Coming soon" badges (10.9 px); "Log in" 43 px wide in Comic Pop.

**After step 3 (the page leftovers): 39 → 0 problems** on all 31 pages × 6 widths (+ the six other themes at 375). The last one was hidden: the admin trips page was 336 px wide at 320 because its two forms sat in a grid whose columns were *at least 20rem (320 px)*: `minmax(min(20rem, 100%), 1fr)` fixes it. To find it, the checker now names the widest boxes whenever a page scrolls sideways (skipping anything inside a box that scrolls by itself).

**Full-screen check** (`npm run check:fullscreen`, [e2e/fullscreen.mjs](../e2e/fullscreen.mjs), ~1 min; registers and signs in once with a temporary customer account and deletes it afterwards): the category animation (Train, opened from the home page) and the Coming soon page at 375 / 768 / 1280 / 1920 px must cover the whole screen and be the top element at the four corners and over the navbar; the train page must not open before one whole pass (2.35 s), and **at the moment the page starts opening the train must be off screen** (a watcher in the page records where it is). Lesson: the first version timed the pass with a timer and failed here (the animation started later than the click on a first visit; the train was mid-screen); the page now waits for the animation's own event.

## Mutation testing

A test only proves something once it has been seen to **fail for the right reason**. For each important protection, the code was deliberately broken, the tests run, and the code restored:

| Mutation | Caught by |
|---|---|
| Lua stock check → `if false` | 3 stock tests |
| dummy-hash timing protection removed | login timing test (4 ms vs 42 ms) |
| `AND used_at IS NULL` removed from the refresh claim | 10 parallel refreshes → all 200 |
| Google `nonce` check / `aud` check removed | exactly the matching ID-token test |
| Redis revocation check removed from `authenticate` | 5 session tests |
| `requireRole` removed from the admin mount | 3 admin tests |
| admin row lock removed | ✗ the HTTP race test **still passed** → too gentle → a service-level 10-round race was added, which fails in round 1 |
| CSRF guard removed | 5 CSRF tests |
| `EXPIRE` removed from the rate-limit script | TTL −1 ("blocked forever") |
| per-email login limiter removed | 3 rate-limit tests |
| reset single-use check removed / reset session revocation removed | 3 tests / 1 test |
| one-hold-per-user check removed | 2 hold tests |
| release forgets to delete the hold | idempotent-release tests |
| stock check removed, seen **through HTTP** | the 300-user race |
| server sale-start check removed | `SALE_NOT_STARTED` test |
| stock rebuild without `NX` | rebuild race, 3/3 runs |
| client: session-over 401s not reported | the `SESSION_REVOKED` client test |
| order insert without `ON CONFLICT DO NOTHING` | the 10-parallel idempotency race |
| paid hold RELEASED instead of consumed | 2 payment tests (stock went back up: an oversell) |
| duplicate-webhook check removed | the sequential duplicate test (the parallel one still passed thanks to the order lock — two independent layers) |
| any webhook signature accepted | both signature tests |
| worker never releases the hold | 3 job tests |
| hold API never schedules the job | 3 job tests (the abandoned hold stays held) |
| new holds not added to the expiry index | the index test |
| re-joining the queue gives a new (later) place | the keep-your-place test |
| holds allowed without a waiting-room pass | the NOT_ADMITTED test |
| lobby window check removed from `join-queue.lua` | the too-early test |
| lobby joiners given arrival numbers instead of the random draw | the fair-draw test (rank correlation 1.000) and the re-draw test |
| chance level "good" never given in line | 4 chance tests |
| admission pause (stock 0) removed | the all-held test |
| `release-hold.lua` always returning tickets to the normal stock | the lucky-pool release test |
| lucky-draw winners chosen by user id instead of draw number | 3 draw tests |
| no wait between lucky-draw rounds | the round-2 test and the two-jobs test |
| stream ends on admission even while waiting for a draw | the live-win test |
| support approval without raising the limit | 2 support tests |
| orders: hold-index clash answered `ORDER_EXISTS` even for the SAME key (the old code) | the 30 × 20 service-level race, 2/2 runs |
| restriction check removed from the hold route | 3 strike tests |
| sold-out fast path ignoring the person's own (expired) hold | the fast-path test |
| "admins can't buy" removed from the hold route | the admin-booking test |
| the admin email alert after an automatic strike removed | the email test |
| Razorpay: payment not checked against THIS order / any signature accepted | the forged-payment test (both) |
| refund without first asking Razorpay whether it already happened | the lost-answer test (money sent back twice) |
| "already restricted" guard removed from `strike()` | the two-strikes-at-once test |
| payment check ignoring a raised limit | the approval test |
| client createEvent sending only name/tickets/sale time (the old code) | the client createEvent test |
| hold rate limiters (per user and per IP) removed | both hold rate-limit tests |
| audit middleware removed from the admin mount | 3 audit tests (role change, event create/edit, reading the log) |
| bus: no trip lock | seat races still pass (the unique index holds); the 10-retries test failed → a duplicate-key fallback added, after which it passes too |
| bus: no trip lock AND the unique seat index dropped | both seat races (double bookings) |
| bus: overdue holds never expired | the expiry test |
| train: no trip lock | both rush tests: only 3 of 10 berths sold (everyone picked the same "first free berth"; the index refused the rest). No double booking |
| train: no lock AND the unique berth index dropped | both rush tests |
| train: the external provider answering `[]` instead of 503 | the provider test |
| booking payments: repeated deliveries not ignored | the duplicate test |
| booking payments: no trip / booking locks in the payment transaction | the payment race test |
| booking payments: cancelling a paid booking doesn't refund | the cancel test |
| holds not checking whether the event was cancelled | the cancel test (a hold → 200) |
| the payment ignoring a cancelled event | the slipped-in-order test (tickets for a cancelled event) |
| the cancel locking the event row first (the opposite order to payments) | the race test: "deadlock detected", 3 of 3 runs |
| purchase-cap check removed from `create-hold.lua` | the hold-refused tests |
| purchase-cap check removed from the payment transaction | the simultaneous-payments test (8 tickets paid) |
| stream cap removed from `stream-open.lua` | 2 stream-cap tests |
| stream slot never given back | 3 stream-cap tests |
| `requireHuman` removed from register | 5 bot-check tests |
| honeypot check disabled | the honeypot test |
| responsive: the admin grid column back to `1fr` (from `minmax(0, 1fr)`) | the responsive check: sideways scroll + 4 elements off screen on a 375px phone |
| the category animation rendered inside the page again (no portal) | `check:fullscreen`: 18 problems: at 1280 / 1920 it covered only the 1080px column (e.g. 420 → 1500 of 1920), and at every width the navbar was on top |
| responsive: the admin trips grid back to `minmax(20rem, 1fr)` | the responsive check: the page 336 px wide at 320, naming both forms |
| responsive: the touch size for bus seats removed | the responsive check: 32 seats at 42×38 px |
| listing: the 30-day window removed | trip-listing.test.js "only a From" (the trip 32 days away was listed) |
| listing: cancelled trips not left out | trip-listing.test.js "only a From" |
| listing: no extra row fetched (so `more` can never be true) | trip-listing.test.js "more than 50" |
| suggestions: choosing one fills only From (not To) | the responsive check: "choosing the train with ↓ and Enter filled … To (empty)" (320) and "clicking the route filled … To (empty)" (1280) |
| suggestions: the To box ignores the chosen From city | citySuggestions.test.js "To: only the routes from the chosen From city" |
| route suggestions: cancelled train trips not left out | train.test.js "routes name their trains" (the cancelled train was offered) |
| route suggestions: the trains ordered latest first | train.test.js "routes name their trains" |
| fare limits: the train schema back to ₹50,000 | fare-limits.test.js "a train: every class at most ₹10,000" |
| fare limits: the database rule on bus fares dropped | fare-limits.test.js: "the database refuses a bigger fare" and "the database's numbers are the same as the list" |
| fare limits: the client's copy changed (train ₹50,000) | fareLimits.test.js: both tests |
| cancelling a trip: the trip row's `FOR UPDATE` removed | admin-trips.test.js the race test failed (the two cancels were no longer one 200 + one 409) |
| cancelling a trip: the refund skipped (bookings cancelled, money kept) | admin-trips.test.js: 3 tests (bus cancel, train cancel, two admins) |
| the overview counting cancelled bus trips | admin-overview.test.js: "only the upcoming bus trip counts" |
| the admin redirect removed from Layout | the responsive check: 7 × "an admin opening … stays on …" |
| the seat map's occupant without "confirmed only" | bus.test.js "a booking with passenger details but NOT paid yet shows nobody": the unpaid passenger's gender appeared |
| bus layout: the 90-places-per-bus limit removed | bus.test.js "sleeper buses with two decks": 15 rows × 4 × 2 decks was accepted |
| saved travellers: the delete without the owner check | travellers.test.js "private": another person deleted Ann's traveller |
| Help & requests: replies waiting for you no longer first | supportRequests.test.js: the order test |
| My bookings: departed trips kept in "Upcoming" | myBookings.test.js: 3 tests |
| the train: the "pass done" flag removed (timer version) | transitionRun.test.js: 2 tests (it waited pass after pass) |
| the train: the safety timer removed | transitionRun.test.js: "no pass signal at all (a background tab) → it still opens" |
| the bus seat page's back link pointed at `/book/bus` | the responsive check: "goes to /book/bus, not the results for this trip (…)" |
| the account menu not wired to `useDismiss` | the responsive check: "Escape does not close the account menu" |
| the past-date check removed from the bus search schema | bus.test.js "search": yesterday answered 200 instead of 400 |
| responsive: `Escape` misspelled in `listenForDismiss` | `dismiss.test.js` "closes on Escape" |
| responsive: the phone menu not wired to `useDismiss` | the responsive check: "Escape does not close the menu", "a tap outside does not close the menu" |
| event confirmation: `order.pool === 'lottery'` condition removed (always `'Event Ticket'`) | `bookingConfirmed.test.js` lucky-draw test |
| event confirmation: `didTransitionToPaid` ignores `previousStatus === 'pending'` | `bookingConfirmed.test.js` `didTransitionToPaid` test |
| event confirmation: `Asia/Kolkata` timezone changed to `UTC` / ticket `#` prefix dropped | `bookingConfirmed.test.js` India date & ticket-number checks |
| returnTo: Google `/?login=` callback param guard removed from `safeReturnTo` | `returnTo.test.js` Google login callback query param test |

> **Verification note (2026-12-17):** Step 2's `App.jsx` `<RequireAuth />` route-gate E2E mutation check (M2.1) and the live server / `check:fullscreen` / `check:responsive` runs require Docker Desktop (PostgreSQL/Redis) and Chrome (deferred while Docker Desktop is unavailable); all 131 client tests, client lint, production build, E2E syntax checks, Step 1 mutations (M1.1–M1.3), and Step 2's `returnTo.js` mutation (M2.2) were verified and passed.

## Load tests

Thousands of users are tested separately, with k6 and SQL verification afterwards: see [19-load-testing.md](19-load-testing.md). Note: while a load test's 10,000 people are in the database, `admin lists users` can fail (its admin is pushed off the first page). Run `loadtest/cleanup.mjs` before the test suite.

## Lessons from flaky and broken runs

- **Race tests failing with `500 INTERNAL_ERROR` all over the suite (2026-11-30):** two full runs failed in different race tests each time (bus seat, train berths, registration, waiting room); the losers got 500s, and the log said `timeout exceeded when trying to connect` / `Connection terminated due to connection timeout`. The machine had **under 1 GB of free memory** (editor, browser and the Docker VM), so PostgreSQL in Docker was too slow to open the many connections a race opens at once (the pool gives up after 2 s). Every failing file passed on its own, and the next full run passed 452/452 with no timeouts. **Check free memory before blaming the code** (`Get-CimInstance Win32_OperatingSystem` → `FreePhysicalMemory`). The race tests now print the losers' status and code ("409 SEATS_TAKEN" vs "500 INTERNAL_ERROR"), which made the cause visible at once.

- **A test that failed once in a full run (orders, same-key race):** it passed 5/5 alone, so it would have been easy to call it "flaky". A stress script (60 rounds × 20 simultaneous calls) reproduced it every time: ~15 errors in 1,200, a real bug since Phase 2 (see [12](12-orders-and-payments.md#orders-and-idempotency-step-2a)). Lesson: a rare failure under load is usually a real race; make it frequent, then fix it.

- **End to end through the real pages (bus and train booking):** headless Chrome drives the website on a separate API (:5099) + Vite (:5199) over the **test** database, like a person: forms filled, buttons clicked, the fake provider paying. It found a bug no unit test could: the shared passenger form didn't send each bus passenger's seat ("Request validation failed"). Its first run also left its admin user behind, and the next suite run showed **3 skipped** (the "last admin" tests): it now deletes its users, trips and refunds when it ends.

- **A failing race test that left data behind (cancel an event):** while checking that the race test catches a deadlock, each failed run left users and paid orders in the test database. The test failed as soon as the cancel deadlocked, but its 8 payments were still running; the cleanup ran under them, and tickets written afterwards blocked the deletes. 9 runs later, the leftover admins made the 3 "last admin" tests **skip** and pushed another test's admin off a 100-user page (**fail**). Fix: `Promise.allSettled`, so the test waits for every payment before it fails. Lesson: a test must finish its own work before failing, or its cleanup races it.

- **A test file that never ends (support inbox):** all 10 tests passed, then the file hung. Its cleanup threw (a real bug: deleting an event broke a table rule on its support requests) before releasing the admin lock and closing connections, so the process never exited. Fixes: the rule (see [17](17-support-inbox.md)), and cleanup in `try … finally`. Lesson: a hanging run often hides an error in `after()`; run the file with `--test-reporter=spec` into a file to see it.

| Symptom | Real cause | Fix |
|---|---|---|
| 7 schema tests failed 1 run in 4 (connection timeout) | too many test files in parallel → CPU starvation | `--test-concurrency=4` |
| whole suite hung 400 s | Docker restarted; ioredis retried forever | `restart: unless-stopped`, `--test-timeout` |
| "expires in 300.001 s" failed 1 run in 3 | Redis clock (Docker) vs Windows clock ≈ 1 ms apart | test tolerance; the code compares Redis time with Redis time only |
| `ECONNREFUSED` in the 300-user race | Windows refuses ~68 of 300 simultaneous new local connections | pooled HTTP client |
| a manual check "missing" an email | the check script killed the servers before output reached the log | wait before stopping; verify with the database |
| a manual check where every call failed | the script didn't wait for Express (Vite answered 502 meanwhile) | wait with `curl -f` |
| manual registrations refused | the real register limit (5/hour from 127.0.0.1) | create manual-test users directly in the database |
| a live check of the worker failed although all tests passed | leftover `npm run dev` trees from earlier checks: `node --watch` restarts its child, so killing only the port's process left an old server (without the test's settings) answering | stop the **whole process tree** (`taskkill /T`); first check which process actually serves the port |
| the first sweep test took 6 s and missed its hold | hundreds of stale holds from a test cleanup that didn't delete hold keys; one batch of 500 didn't reach the test's hold | the sweep loops until done; one shared cleanup helper |
| `jobs.test.js` failed after adding the cleanup helper | a normal `import` is hoisted, so the helper loaded `env.js` before the test applied its settings | dynamic `await import()` in that file |
| 1 test failed in 2 of 3 full runs, a different one each time (Phase 4) | `admitWaiting()` admits people in EVERY active room, so one test file's admission ticks admitted people in another file's rooms; a development worker would do the same | waiting-room keys get a prefix (`test-wr` in `.env.test`), and tests call `admitWaiting({ eventIds })` for their own rooms only. Also: the commit before this fix (`66eca00`) was pushed with that failure — the command chained steps with `;`, so it continued after `npm test` failed. Now: tests first, and stop on any failure |
| `register.test.js` stopped mid-file once under the full parallel suite | **not explained yet**: didn't recur in 3 full runs and 4 single runs; watch for it | — |
| "An Application Control policy has blocked this file" once | Windows security re-checking a native file just after Docker restarted (unproven) | didn't recur; oxlint (always blocked) was replaced by ESLint |
