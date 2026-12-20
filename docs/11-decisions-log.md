# 11 · Decisions log

Every significant choice, the alternatives considered, and why. Newest at the bottom of each section.

## Foundations

| Decision | Alternatives | Why |
|---|---|---|
| Redis for contended short-lived state, PostgreSQL as the truth | only PostgreSQL; only Redis | Redis handles one hot counter in microseconds; PostgreSQL gives durability and constraints. If they disagree, PostgreSQL wins |
| Plain SQL with `pg` | Prisma / an ORM | learning SQL, transactions and locks directly |
| Hand-written migration runner | a migration library | small, transparent; each file in its own transaction; idempotent |
| Node's built-in test runner (server), Vitest (client) | Jest | no extra dependency on the server; Vitest matches Vite |
| Docker Compose for the databases only; Node runs on the host | everything in Docker | instant restarts and easy debugging while developing (containerise for deployment) |
| `restart: unless-stopped` | manual restarts | containers come back after Docker or the PC restarts |
| ESLint | oxlint | oxlint's native binary is blocked by Windows Application Control on this machine |

## Concurrency (Phase 1)

| Decision | Alternatives | Why |
|---|---|---|
| Show the broken check-then-act version first and keep it | only show the fix | the before/after demo is the clearest explanation of the problem |
| Lua script for holds | `DECRBY` + undo; PostgreSQL `FOR UPDATE` | atomic without false refusals or lost tickets; no queueing on one row |
| One active hold per user per event; max 4 tickets; 5 minutes | no limits | stops one person (or bot) holding everything |
| Holds expire via an `expiresAt` field, released explicitly | Redis TTL | a TTL would delete the record and lose the tickets |
| Lazy expiry of your own hold (in the script) and on read | wait for the Phase 3 worker | nobody is blocked by their own stale hold |
| Redis's clock (`TIME`) for every expiry | Node's clock | one clock; servers' clocks differ |
| Stock created with the event + rebuilt from PostgreSQL (`SET NX`) when missing | load at startup only; count from PostgreSQL every request | survives Redis restarts at any time; `NX` prevents a late rebuild creating tickets |
| `serverTime` in responses | trust the browser clock | correct countdowns on devices with wrong clocks |
| The server enforces `saleStartsAt` | only hide the button | the browser is not a security boundary |
| Hold rate limit later (Phase 5) | now | scope; one-hold-per-user already limits abuse |

## Authentication

| Decision | Alternatives | Why |
|---|---|---|
| Build full auth before Phase 1 Step 4 (user's request) | keep blueprint order | real users needed for holds and later orders |
| argon2id (19 MiB, t=2, p=1) | bcrypt | OWASP's first choice; memory-hard |
| 10–128 chars + top-1,000 common list, no forced complexity | composition rules; HIBP API | NIST guidance; offline; the max stops hashing DoS |
| 409 `EMAIL_TAKEN` on register | generic message | honest UX; rate limiting slows enumeration (generic needs email verification) |
| `jose`, HS256 for our tokens | `jsonwebtoken`; RS256 | modern library; one server signs and verifies |
| 15-min access token + rotating refresh token (7 days sliding, 30-day session) | long-lived JWT; sessions only | fast checks with revocable long-term login |
| Refresh-token reuse detection with a 10-s grace window | strict (always revoke) | detect theft without logging out users with two tabs |
| Redis revoked-session check on every request, **fail closed** | accept 15-min window; fail open | logout and theft response take effect instantly; never let a revoked token through |
| **Both tokens in HttpOnly Secure SameSite=Strict cookies**, cookie-only auth (user's request) | access token in JS memory + Bearer header | XSS can't steal tokens; the frontend holds no secrets. Cost: CSRF protection becomes our job |
| CSRF: SameSite=Strict + `Sec-Fetch-Site`/`Origin` guard | SameSite alone; CSRF tokens | two layers, no extra round trips |
| `COOKIE_SECURE` escape hatch (default on, never off in production) | always Secure | some local tools refuse Secure cookies over http |
| Roles `user`/`admin`; first admin via CLI; default-deny admin router | API to promote; per-route guards | no self-promotion path; no route can forget the guard |
| Demotion revokes sessions instantly; promotion at next refresh | revoke on every change | losing power must be instant; gaining it can wait |
| Last admin protected with row locks + actor re-check inside the transaction | count-then-update | check-then-act and TOCTOU races |
| Rate limiting: fixed window in Lua, **fail open**, IP + email for login failures | sliding window; token bucket; per-email only | simple and atomic; protection, not security; avoids lock-out attacks |
| `TRUST_PROXY` explicit | trust `X-Forwarded-For` | the header can be forged |
| Password reset: `#fragment` token, 15 min, single use, newest only, async email, revoke all sessions, redirect to login | `?query`; auto-login | keep tokens out of logs; no timing leak; evict whoever knew the old password |
| Console mailer behind a transport interface | real provider now | no setup needed; swappable at deployment |
| Google: hand-built OIDC with `jose` + `fetch` | `openid-client` | every step visible for learning; `jose` does the cryptography |
| Google linking: "verified email wins" | refuse and ask to link manually | defeats account pre-hijacking without extra UI |

## Orders & payment (Phase 2)

| Decision | Alternatives | Why |
|---|---|---|
| `npm run seed:demo` + home page lists events | manual setup only | a fresh database showed only the sign-in pages |
| Money as whole **paise** (`INTEGER`) | decimals / floats | `0.1 + 0.2 ≠ 0.3`; Razorpay also uses paise |
| Price read from the database when ordering | price sent by the client | the client must never choose what it pays |
| `Idempotency-Key` header made by the browser per checkout attempt; `ON CONFLICT DO NOTHING` | key derived from the hold | industry standard; same key → same order even under 10 parallel clicks |
| One order per hold (partial unique index) | — | a second tab with another key gets `409 ORDER_EXISTS` + the existing order |
| Order deadline = hold deadline; lazy expiry on read | separate timer | one clock, one rule; the Phase 3 worker will expire everyone |
| Ticket numbers from `events.tickets_sold` with a `CHECK` | `MAX()+1`; Redis counter | atomic, and the database refuses an oversell itself |
| Fake provider + HMAC-signed webhook (2b) | browser says "paid"; Razorpay now | never trust the client for money; same shape as Razorpay |
| Late payment: confirm if tickets still available, else failed + refund needed (2c) | always refuse | fair and safe |

## Background jobs (Phase 3)

| Decision | Alternatives | Why |
|---|---|---|
| BullMQ, one delayed "expire-hold" job per hold, scheduled when the hold is created | a timer scanning every few seconds; Redis key-expiry notifications | precise timing, retries, dead-letter queue; key-expiry events are not guaranteed to be delivered |
| Worker in its own process (`npm run worker`, also started by `npm run dev`) | inside the API process | crash isolation; API and workers restart and scale separately |
| One job expires the hold AND its pending order | two jobs | the order's deadline is the hold's deadline: one clock, one rule |
| Job delay measured with Redis's clock; a job that runs early fails and is retried | Node's clock | expiresAt comes from Redis |
| Jobs idempotent (`already_gone`, release returns tickets once) | — | BullMQ delivers at least once |
| Failed jobs kept (`removeOnFail: false`) | auto-delete | a dead-letter queue: nothing fails silently |
| Scheduling failure does not fail the hold | fail the request | the 3b safety-net sweep catches missing jobs |
| Safety net: sorted-set index `holds:by-expiry` maintained inside the Lua scripts + a 60-second sweep | `SCAN hold:*` every time; no safety net | one fast query; atomic, so the index never disagrees with the holds |
| Sweep loops in batches of 500 until done (≤ 50 batches/run) | one batch per run | more than 500 holds can expire in a minute after a big sale |
| `upsertJobScheduler` for the sweep, called by every worker at startup | one designated scheduler process | idempotent: still exactly one schedule |
| `HOLD_SECONDS` configurable (default 300) | constant | tests use 1-second holds |
| Separate Redis connection for BullMQ (`maxRetriesPerRequest: null`) | share the API's fail-fast connection | workers must wait for Redis, API requests must not |

## Waiting room (Phase 4)

| Decision | Alternatives | Why |
|---|---|---|
| Per-event `admission_per_second` (NULL = no room) | always on; global setting | existing events and tests unchanged; each sale chooses its own rate |
| Sorted set with arrival numbers from `INCR` | Redis list; timestamps as scores | O(log n) position lookups; one place per user; counters never tie |
| Join and admit as Lua scripts | separate commands | joining twice / admitting twice / leaving a room un-checked are all check-then-act races |
| Admission worker: N per second for rooms in `wr:active` | admit when someone leaves | predictable load (admission control); only active rooms are checked |
| Pass = Redis key with a 10-minute TTL | a signed token | instant revocation possible, one lookup, expiry handled by Redis (no side effect needed — a fit for TTL) |
| Queue opens before the sale (lobby) | only after the sale opens | fair order among people who came early; admission starts at sale time |
| Must be signed in to queue | anonymous queue | one place per account; bots need accounts (Phase 5 adds more) |

## Protection (Phase 5)

| Decision | Rejected | Why |
|---|---|---|
| Ticket-path limits per **user** (strict) and per **IP** (generous) | per IP only | many real buyers share one IP (campus Wi-Fi); a per-user limit is exact |
| Per-IP limit **before** `authenticate`, per-user after | both after | turn floods away before any cookie work; per-user needs `req.user` |
| Reuse the fixed-window limiter | token bucket, sliding log | already tested; the window-edge burst is harmless when one hold per user is enforced anyway |
| Purchase cap 4 per person per event, checked in `create-hold.lua` **and** in the payment transaction | Redis only; PostgreSQL only | Redis refuses fast and atomically; PostgreSQL (event row locked) is the truth and sees simultaneous payments Redis can't |
| `bought` counted inside `consume-hold.lua` | a separate `INCRBY` after the commit | no gap where the hold is gone but not yet counted |
| Over the cap at payment → `failed` + refund logged | reject the webhook | the money already moved; same policy as a late payment that finds no tickets |
| At most 3 live streams per user, extra tabs poll | one stream (newest wins); counter in server memory; browser-only `BroadcastChannel` | simple, works with several servers, and the server enforces it (a script ignores the browser) |
| Stream count with a 15-min TTL, deleted at 0 | no TTL | a crashed server can't leave slots taken forever, and the count can never go negative |
| Cloudflare Turnstile on register and queue join | proof-of-work; honeypot only; email verification | stops automated browsers, free, invisible for most people; PoW only adds cost; email verification needs a real mail provider (Phase 7) |
| Bot check fails **open** when Cloudflare is unreachable, closed on a wrong secret | always closed | an outage elsewhere must not stop a sale; our own misconfiguration must be loud |
| Site key served by `GET /api/config` | a Vite env variable | one place to configure; client and server can't disagree |
| Bot check after validation | before | a typo doesn't use up the single-use token |
| Honeypot answers like a failed check | pretend success | tells a bot nothing, and keeps the code simple |

## Waiting room, part 2 (lobby window, fair draw, chance)

| Decision | Rejected | Why |
|---|---|---|
| The lobby opens `lobby_minutes` (default 15) before the sale | joining any time after the event is created | nobody can take place #1 days ahead; a short window keeps the lobby small and honest |
| Window checked inside `join-queue.lua` with Redis `TIME` | checked in Node | one clock for every server, and the check and the join are one atomic step |
| **Hybrid order**: random places for everyone in the lobby, first come first served after the sale opens | pure first come; pure random | first come rewards the fastest click (and bots) and just moves the spike; pure random lets latecomers overtake people who waited |
| Random score at join time (lobby < 1, later arrivals ≥ 1) | a shuffle job at the sale's start | no extra moving part that could fail or run late at the busiest second; admission and positions work unchanged |
| Random numbers from Node `crypto.randomBytes`, passed to Lua | Lua `math.random` | a proper random source, nothing predictable |
| Chance shown as a level (good / maybe / unlikely), assuming 2 tickets per buyer | an exact percentage | the inputs are guesses; a precise-looking number would mislead |
| Two kinds of sold out: `all_held` (stock 0, holds may come back) and `sold_out` (every ticket paid, from PostgreSQL) | one "sold out" | telling people to leave while tickets may still come back would be wrong, and so would making them wait when none can |
| Admission pauses while the stock is 0 | keep admitting | a pass with nothing to buy is wasted; returned tickets should go to the next people in line |
| Positions hidden in the lobby | show the drawn place early | "drawn at 11:00" is clearer, and nobody refreshes hoping for a better number (re-joining keeps the score anyway) |

## Lucky draw

| Decision | Rejected | Why |
|---|---|---|
| A separate Redis stock for the draw's tickets | one stock with a "reserved" number | the line physically can't take them; the same atomic Lua scripts work for both pools |
| Every hold and order records its pool | infer it later | released, expired and late-paid tickets must go back to (or come from) the right pool, and each pool must be rebuildable from PostgreSQL |
| At most 50 %, needs a waiting room | any % | at 100 % the line is pointless; the entrants are the waiting room |
| Provably fair draw: commit (SHA-256 of a secret seed, public from the start), reveal at the draw | "trust us" | the admin can't pick winners or re-roll the seed after seeing who entered; anyone can check |
| Draw number = HMAC-SHA256(seed, "event:user"), lowest wins | shuffle the list with a seeded generator | each number depends only on the seed and that person: simple to check, unaffected by who else joined |
| Draw at a fixed time, then 2 more rounds and a close, each a full round after the previous | draw when the normal tickets run out | predictable and can't be gamed; winners always get their full 10 minutes, even after a worker outage |
| Entrants frozen at round 1 | keep adding people | the draw must be reproducible from the seed and a fixed list |

## Support inbox

| Decision | Rejected | Why |
|---|---|---|
| Approving "more tickets" raises the limit for that person and event (`purchase_limit_overrides`) | admins buying for people; a global higher limit | the exception stays an exception, and both checks (Redis and PostgreSQL) use the same number |
| Limit read from PostgreSQL on each hold (one PK lookup) | cached in Redis | an approval takes effect at once; one more fast query on a path that already reads the event |
| One open request per person, kind and event | unlimited | asking twice doesn't jump the queue; the person is sent to their existing conversation |
| Decisions only from `open` (`UPDATE … WHERE status = 'open'`), approval + raise in one transaction | check then update | two admins can't both decide; never an approval without its raise |
| Requests kept (event set NULL) if an event is deleted | cascade delete | the conversation is a record |

## Bot strikes (Phase 5e)

| Decision | Rejected | Why |
|---|---|---|
| Strikes only from per-account evidence (refused actions, missing/fake bot tokens), scored over 10 minutes | instant ban on one signal; IP-based signals | detection is never certain; one IP is shared by many real people |
| 20 points / 10 min; missing token 5, fake token 2, refused action 1 | one fixed rule | weights match how sure each signal is (an expired token can happen to a person) |
| Suspension 15 days, ban on a 2nd strike within a year; overturned strikes don't count | permanent ban at once | proportional, and mistakes can be undone |
| Restricted = booking paused, account still usable | log them out | they must see why and be able to appeal |
| Restriction checked in PostgreSQL; expiry by date, no job | a Redis flag + a reopen job | always right; nothing to forget to run |
| Cleanup on a strike (holds, orders, queue, passes) | leave them | a bot account must not keep tickets tied up |
| Appeals in the support inbox; upholding overturns in the same transaction | a separate appeals system | one inbox for people and admins |

## Load testing (Phase 6)

| Decision | Rejected | Why |
|---|---|---|
| k6 in Docker, arrival-rate scenarios | k6 installed on Windows; 10,000 simultaneous virtual users | nothing to install; this laptop can't hold 10,000 virtual users, and the server sees the same arrivals either way |
| The API under test as a Linux container in the Docker network | the API on Windows | Windows / Docker Desktop port forwarding refused connections before they reached Node: that measured the laptop, not the app |
| Verify with SQL after every run | trust k6's error count | "no errors" doesn't prove "not oversold"; the data does |
| Hot data (event, restrictions, limits) cached in memory for 1 s, single-flight | a database query per click; a Redis cache | the load test showed 4 queries per click overwhelming the pool; 1 s of staleness across servers is acceptable, and payment always reads the database |
| Sold-out fast path from Redis before per-person work | the full path for every click | ~97 % of clicks in a sell-out are "sold out"; they shouldn't cost database queries |
| Restricted accounts listed in a Redis set (rebuilt from PostgreSQL, hourly too) | ask PostgreSQL for every new person | a cache can't help people it has never seen |

## The admin side

| Decision | Rejected | Why |
|---|---|---|
| Admins can't buy or send support requests (server 403 + hidden in the page) | only hide the buttons; let admins buy | organisers mustn't compete with fans; hiding alone protects nothing |
| Manage events shows live numbers from where they live (sold: PostgreSQL; left/held/in line: Redis) | a nightly report | admins watch a sale as it happens |
| Edit: name any time; price, time, waiting room only before the sale; tickets and lucky-draw settings never | edit anything | fairness to people who already queued or paid; stock and the draw's seed are built on the fixed values |
| "Jobs" renamed "System" with a worker light | remove the page | an admin must notice when nothing releases holds or admits people |
| Bot notifications: a badge + list with the email, "mark as seen"; hand-made restrictions start as seen | emails now; live pop-ups | works without an email provider (Phase 7); accounts have only an email to identify them |

## Deployment (Phase 7)

| Decision | Rejected | Why |
|---|---|---|
| One service serves the API and the website | a separate static site | same origin: `SameSite=Strict` cookies and the CSRF check work as in development; one address |
| Multi-stage Docker image; migrations at start | build tools in the image; migrations by hand | small image; the database is always current |
| Resend over its HTTP API | SMTP; an SDK | one `fetch`, no new dependency; free tier |
| Emails through the job queue | send inline | retries and crash-safety (a reset email used to be lost on a crash) |
| Railway recommended | Render free tier; Fly.io; a VPS | Dockerfile from GitHub, managed PostgreSQL + Redis, a worker service, simple |
| Razorpay over plain HTTPS + HMAC | the Razorpay SDK | three small functions; no dependency; easy to fake in tests |
| Page confirmation (signature) AND webhook, both into the same transaction | webhook only | the page gets an answer at once; the webhook covers closed tabs; idempotency makes both safe |
| A Razorpay `payment.failed` doesn't fail the order | fail it | it's one attempt; the person can retry in the same window; expiry handles giving up |
| Fake provider OFF when Razorpay is configured | keep both | nobody should get tickets with a fake "Pay" on a real deployment |

## Test database and CI

| Decision | Rejected | Why |
|---|---|---|
| A separate test database (`ticketing_test`) and Redis database 1, created + migrated by `pretest` | sharing the development data | tests and development kept affecting each other (skipped admin tests, load-test users, leftovers) |
| Advisory lock around migrations | hope files don't migrate at the same time | parallel test files (and several servers starting) would race on a fresh database |
| Outside services forced off in `.env.test` | trust `.env` | a developer's real keys must never make tests send real emails or payments |
| GitHub Actions with service containers | no CI; mocks | the same real PostgreSQL and Redis as development, on every push |

## Refunds

| Decision | Rejected | Why |
|---|---|---|
| A `refunds` row in the payment transaction, processed by a job | refund inline in the webhook | the webhook answers at once; the refund is retried if the provider is down; nothing owed is forgotten |
| `UNIQUE (payment_id)` | check in code | a payment can never be refunded twice, whatever runs at the same time |
| Ask the provider first, tagged with our refund id | trust that a failed call refunded nothing | a timeout can hide a refund that happened |

## Admin audit log

| Decision | Rejected | Why |
|---|---|---|
| One middleware on the whole admin router ("default audited") | a `writeAudit` call in every admin route | a new admin route can't forget it, the same idea as "default deny" |
| Recorded after the response, only if it succeeded | before the action; also failures | only what actually changed is history; a refused request changed nothing |
| Append-only by a database trigger | "the code never updates it" | even a bug, or someone with the app's database access, can't quietly rewrite history |
| `admin_email` stored, `admin_id` without a foreign key | a foreign key to users | the record must outlive the admin's account |
| Writes from the command line recorded too ("command line (set-role)") | HTTP only | making the first admin is the most powerful change of all |

## Cancelling an event

| Decision | Rejected | Why |
|---|---|---|
| Mark cancelled, keep everything | delete the event | the event and its orders are the record of who paid and who is owed money |
| The refunds recorded in the cancel's transaction | refund one by one afterwards | if the cancel commits, every refund owed is on record; nobody can be forgotten |
| Orders locked first, the event row last | lock the event first (simpler to read) | payments lock order → event; the opposite order deadlocks (measured: 6 of 8 race runs) |
| The payment re-checks `cancelled_at` under the event lock | trust that the cancel saw every order | an order created in the instant of the cancel would otherwise become tickets for a cancelled event |
| A new order status `cancelled` | reuse `failed` | "the event was cancelled" isn't a failed payment; My orders says which |

## Modern page styles (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| Restyle with CSS on the existing markup, plus small markup changes where needed (event cards, event hero, 404) | rewrite every page / a UI library | no behaviour changes, no new dependency; the tests and flows keep working |
| A sidebar for the admin area | ten links in the top bar | they didn't fit, especially on phones |
| Plain lists, forms and buttons styled automatically | a class on every element | older pages look right without touching each one |
| A brand panel beside the login form via `:has()` | edit four pages | one CSS rule; modern browsers support it |

## Bus and train booking pages

| Decision | Rejected | Why |
|---|---|---|
| One API client and one booking page for both kinds | a copy per kind | the backend shapes are the same; one place to fix |
| The search in the URL | component state only | back button and shared links show the same results |
| Route suggestions from a small public endpoint | free text only | people shouldn't have to guess exact city names |
| One "My bookings" page with Bus / Train / Events | a page per kind | one place for everything a person booked |
| End-to-end test on a separate API + test database | against the development server | real pages, real payments flow, no development data touched |

## Paying for bus and train bookings (step 4)

| Decision | Rejected | Why |
|---|---|---|
| One shared module (booking-payments) with an adapter per kind; modules register themselves | payment code in each module; or reuse the event orders' payment code | the rules are written and tested once; bus and train stay isolated; the tested event payments are untouched |
| Passenger details first, then pay; free trips confirm at once | pay first | the receipt and the PNR need the travellers; paying for an empty booking makes no sense |
| A payment after the hold ran out is confirmed if its seats are still free | always refund late payments | the person paid; refund only when we really can't deliver |
| `refunds` gets `booking_kind` + `booking_id` with a CHECK (exactly one target) | a second refunds table | one refund job, one admin list, one email for every refund |
| The PNR is given on payment | on passenger details | a PNR means a confirmed ticket |

## Design system (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| Design tokens in one CSS file (custom properties), every colour a token | a UI library (Tailwind, a component kit) | no new dependency, no rewrite of every page; one file to rebrand the site |
| One shared animation scene (SceneBackdrop) + one vehicle livery | a themed background per category | the user's brief: one platform, four categories; only the moving objects differ |
| Tokens straight in SVG attributes (`fill="var(--…)"`) | redraw with CSS classes | browsers resolve them (checked in Chrome): the drawings stay as they were |
| Category accent colours kept, but only on the icon tile, top bar and badge | one colour for everything | a quick recognition aid; the rest of the look is identical |
| Building blocks as CSS classes; React components only where they remove repetition | a component for every button and card | lightweight; the existing pages already use these classes |

## Who sleeps where on the seat map (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Show the gender of a booked place (the user chose "yes") | all booked places alike | as on Indian bus apps: women can choose to sleep near women |
| Gender only, never a name, age or account | more details | the least that serves the purpose |
| Only CONFIRMED bookings | every taken place with passenger details | an unpaid hold may never happen; it must not reveal anything (mutation-tested) |
| Woman and man differ by shape (hair) and colour, and are said in words | colour only | colour alone fails colour-blind people and screen readers |

## Sleeper buses and two decks (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Two columns on the trip (berth type, decks) and a deck letter in the label (L… / U…) | a seats table with a deck column | the seat locks, the unique "one active booking per seat" index and every query already work on labels: nothing else had to change |
| One deck keeps its old labels (1A…) | relabel every bus | existing trips and bookings stay valid |
| The 90-places limit counts both decks | 90 per deck | the table's existing check is on the whole label list |

## Saved travellers (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| A separate endpoint, called after the details are accepted | save inside the bus / train confirm | the booking stays exactly as tested; remembering can fail without touching it |
| "Remember" ticked by default, shown right above the button | always save silently | the person's data, the person's choice; ticked because that's what most people want |
| Unique by name per person (any letter case) | a new row every time | the same person booked twice is one traveller; a birthday updates the age |
| At most 20, the least recently used go | unlimited | a family's list, not an address book |

## Help & requests (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| The list endpoint carries each request's latest message (shortened) and the message count | load every conversation | one request for the whole page; the conversation page still has the full text |
| Status in words that say whose turn it is | the raw status ("open") | "The organisers replied" tells the person to act; "open" doesn't |

## My bookings (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| One list of cards for bus, train and events, in Upcoming / Past / Cancelled tabs | a section per type (the old page) | people think "what's coming up", not "which product"; the next step is on each card |
| Event tickets count as upcoming while paid | split them by date | events have only a sale date in the data, no performance date: no honest way to call them "past" |
| Tab counts only when above zero | always | three tabs with three counts didn't fit a 320px phone; an empty tab says so itself |

## The train passes the whole way (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Open the page on the animation's own `animationiteration` event | a timer that predicts when a pass ends | measured: on a first visit the animation starts hundreds of ms after the click, so the timer opened the page with the train mid-screen |
| The empty-track moment at the START of each pass (0.2 s off the left edge) | at the end | the page needs a frame or two to begin its exit after the event; the next train is still off screen then |
| A safety timer (one pass + 0.5 s) | wait for the event forever | a background tab may not run animations or fire their events |
| Train-only minimum = one pass (2.35 s); the others keep 1.3 s | 1.3 s for all | the user asked to always see the train cross from one end to the other |

## One look, no theme picker (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Remove the picker AND the nine try-out themes, their switch, font and petals | hide the picker only | ~630 lines of CSS and a 51 KB font nobody could reach; one look is simpler to keep consistent (the history keeps them) |

## Trips listed before any search (2026-11-30)

| Decision | Rejected | Why |
|---|---|---|
| Every filter of `GET /api/{bus,train}/trips` optional | a separate `/trips/upcoming` endpoint | one endpoint, one set of rules and the same cards; "from Pune, any day" works too (agreed in the redesign plan, 2026-11-28) |
| No date = the next 30 days, at most 50 trips, soonest first | everything upcoming | a page that loads fast and reads well; the user confirmed 30 / 50 |
| `more: true` from fetching one extra row | a separate `count(*)` | one query; the page only needs "are there more?" to say "search to narrow it down" |
| The answer became `{ trips, more }` (was `{ trips }`) | a header | plain JSON the client already reads; the old field is unchanged |
| The filter SQL shared by both searches (`lib/tripListing.js`) | the same WHERE written twice | the rules (window, departed, cancelled) can't drift apart between buses and trains |

## Train names in the city search (2026-11-30)

| Decision | Rejected | Why |
|---|---|---|
| Our own suggestion box (ARIA combobox) | the browser's `<datalist>` with labels; a library (Downshift, Headless UI, react-select) | the datalist can't be styled and hardly shows on phones (labels missing in Firefox and iPhones); a library is a new dependency that fights the design tokens; the box is ~120 lines and its rules are a tested pure function |
| The trains come with the routes (`GET …/routes` lists them) | a search request per key press | one request when the page opens; nothing to wait for while typing; no extra load on the API |
| Choosing a train or a route fills From AND To | fill only the box being typed in | a train runs between two places: the user's choice (2026-11-30) |
| Trains are searched from 2 letters on, at most 8 suggestions, 3 kept for trains | everything that matches | one letter matches almost every name; a short list is readable on a phone |

## Fare limits (2026-11-30)

| Decision | Rejected | Why |
|---|---|---|
| One list of limits (`server/src/lib/fareLimits.js`) used by every schema | a number written in each schema | the user's rule is one table (event ₹1,00,000, flight ₹50,000, movie/train/bus ₹10,000); one place to change it |
| Also CHECK rules in the database (migration 022), with a test that they equal the list | the API's checks only | a script or a hand-written UPDATE can't store a bigger fare; the test stops the two drifting apart |
| Flight and movie limits written down now | wait until they are built | they're the user's numbers; the list is ready when those bookings exist (no tables yet, so no database rule) |
| The client keeps a copy for its hints, compared with the server's by a test | an API endpoint for the limits | numbers that change almost never: a copy + a test is simpler than another request |

## Admin trip management (2026-11-30)

| Decision | Rejected | Why |
|---|---|---|
| Separate Bus trips and Trains sections, each a list + a trip page | one "Buses & trains" page with two forms and two lists | the user's option B; each kind gets filters and room for its own numbers |
| One server module for both kinds (`admin.trips.js`, a table of differences) | the same code twice in bus/ and train/ | the cancel rules (lock order, refunds) are written and tested once |
| Cancel = lock the trip, then its bookings, refunds recorded in the same transaction, sent after the commit | refunds inside the transaction, or a background sweep | the order every booking change uses, so they queue instead of deadlocking (the race tests run it against holds and a second admin); a refund row can't be lost, and the payment provider is never called while rows are locked |
| A reason is required and kept on the trip | cancel without a reason | customers and the audit log should be able to see why |
| Cancelled trips stay (a "Cancelled" tab), nothing deleted | deleting the trip | the bookings and refunds point at it; history matters |
| Departed trips can't be cancelled | allow it | the journey happened (or not) outside the app: refunds then are a support case, not a button |

## The admin console (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| A separate console frame for admins (own sidebar, top bar, no customer navbar/footer) | the customer site with an admin sidebar under /admin | the user asked for a completely different interface; admins run the sale, they don't book |
| Admins are redirected away from every booking page (to the Overview) | hide the links only | an old link or a typed address would still show booking screens; the server refuses admin bookings anyway |
| One overview endpoint with all the counts | the Overview calling five endpoints | one request, one consistent moment, easy to test |
| Test the counts inside a rolled-back REPEATABLE READ transaction | before/after counts on the shared test database | other test files run in parallel and add or delete rows: before/after would be flaky |

## Back links and the trip cards (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Back links to a real address (the results for the trip's route and day) | `navigate(-1)` | the browser history is empty after a shared link or a refresh: "back" did nothing or left the site |
| One BackLink component at the top of inner pages | a different link at the top or the bottom of each page | the same place and look everywhere; easy to test |
| Classes as aligned grid rows, two lines on phones | a table | a table can't fold into two lines on a phone without losing its columns |

## Future dates only (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Refuse a past search date on the server (`400`, field `query.date`) as well as in the browser | the date box's `min` alone | `min` is a hint: a typed URL or another client skips it; the server is the rule |
| "Today" = the calendar day in India | the server's or the device's time zone | trips are sold for Indian dates; just after midnight in India it is still yesterday in UTC |
| Today is allowed | tomorrow onwards only | trips later today can still be booked; departed ones are refused at hold time (409) |
| A past date in a link is explained, not searched | search and show the server's error | a clear sentence beats a validation error, and no request is wasted |

## Navigation and the account section (2026-11-29)

| Decision | Rejected | Why |
|---|---|---|
| Shortcuts in the bar, everything personal in an account menu | every link in the bar (the old bar: links + the full email + a Log out button) | the user found the bar a mess; the places people go most stay one click away |
| A disclosure button + panel (`aria-expanded`) | an ARIA `role="menu"` | a menu role promises arrow-key navigation; plain links in a panel are simpler and fully keyboard-usable |
| The name before the @ on the button | the full email | short and recognisable; the panel shows the full email |
| The rules as data (lib/navigation.js) | conditions inside the JSX | testable without a browser; one place to change who sees what |

## The "Premium travel" design (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| Show the user a one-page standalone preview first | restyle the site and iterate on it | the user had rejected nine themes; a throwaway page costs nothing to change and touches no code |
| Navy + ONE amber accent; amber only for the main action (`--cta`) | amber for every button / navy buttons | one accent reads as premium and tells you where to click; amber *text* on white would be unreadable, so text accents stay navy |
| The preview's layout rebuilt with the app's real components (search form, category transitions, event cards) | paste the preview's HTML | one search form and one event card for the whole site; the animations and the data keep working |
| Real numbers instead of the preview's sample figures | keep "1,240 people booking", "4.9★ from 12k reviews" | the project never shows invented data; counts come from the API |
| The home page drops the reading-column width (`.app.app--home`) | a 100vw hero | 100vw includes the scrollbar and scrolls sideways on desktop |

## Full-screen animation and its timing (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| The animation and Coming soon render into `<body>` (React portal) | make the page's fade-in opacity-only | a transformed (or filtered, or blurred) ancestor becomes the frame of a `position: fixed` layer; a portal is immune to whatever any page does later |
| At least 1.3 s, at most 10 s, playing until the data is there (the user's rule) | 2.5 s minimum | snappier: a fast load opens in ~1.85 s instead of ~2.95 s; the scenes' one-off moves were shortened to finish by ~1.2 s |

## Responsive design (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| Measure first: an automatic checker for every page at 6 widths, before changing CSS | fix what looks wrong in a few screenshots | a person misses a 2 px overflow or a 38 px tap target; the checker finds them on all 31 pages and proves a fix worked |
| Our own small DevTools-protocol driver (Node's built-in WebSocket) | Playwright / Puppeteer | no new dependency or browser download; the same approach as the earlier page tours |
| Checker kept in the repo (`e2e/`), output git-ignored | scripts in a temporary folder | later sessions (and the user) can run it again |
| Mobile-first where the layout lives (shell, navbar, admin sidebar, grids, booking pages, forms), with standard breakpoints | a full rewrite of App.css; or patching each problem | most of the benefit at a fraction of the risk to 31 working pages and 8 themes |
| 44×44 px tap targets, 16 px inputs, only on touch screens (`pointer: coarse`) | the same sizes everywhere | fingers need them; mouse layouts stay compact |

## Themes (2026-11-28)

| Decision | Rejected | Why |
|---|---|---|
| **Sketchbook** (doodle) becomes the default; the picker stays until the user has seen it live | delete the other eight now | the user found the eight boring and asked for light colours with a little dark, doodle style, live text; removing the rest is one small step once they're sure |
| Self-host the handwriting font (Caveat, OFL) | Google Fonts | no third-party request (privacy), no change to the production CSP; 51 KB |
| `font-size-adjust` for the handwriting | a bigger font-size on every heading | handwriting has small lowercase letters; one rule matches it to the body text everywhere |
| A new storage key (`theme.v2`) | keep `theme` | browsers that had tried an old theme would never see the new default |
| Themes as token overrides under `<html data-theme>` | a separate stylesheet per theme; CSS-in-JS | the pages already use only tokens, so one block per theme re-skins everything, the animations included |
| 6 modern + 2 playful (Comic Pop, Anime Sakura) to try on the real pages | pick from mock-ups | a look is easier to choose on the real pages; playful styles suit browsing more than checkout, so the user decides with the real pages in front of them |
| Apply the saved theme in `main.jsx` before the first render | an inline `<script>` in index.html | the production CSP forbids inline scripts; before-render still avoids a flash |
| `--on-gradient` separate from `--on-primary` | one "text on brand" colour | dark themes need dark text on bright buttons but white text on the gradient hero |
| Keep the picker until the user chooses | ship a single theme now | the choice is the user's; afterwards: make it the default, and remove the rest or keep the picker |

## Train booking

| Decision | Rejected | Why |
|---|---|---|
| Its own module and tables (migration 017), separate from bus | one "transport" module | trains have classes, coaches, berths allocated by the operator and PNRs; separate, a change to one can't break the other |
| A provider interface: local inventory by default, an external partner behind `TRAIN_PROVIDER=external` | call an Indian Railways API | there is no public booking API (IRCTC sells itself or via licensed agents); the external provider answers 503 until a partner exists, never invented data |
| The server allocates berths (first free in class order) | the customer picks berths | how train booking works; and a simple, fair rule |
| Trip-row lock while allocating | rely on the unique index | measured: without the lock, everyone computes the same first free berth and only 3 of 10 sold; the index alone keeps it safe but not full |
| Random 10-digit PNR, UNIQUE, retried on a clash | a sequence | not guessable from another booking |

## Bus booking

| Decision | Rejected | Why |
|---|---|---|
| Its own module and tables (modules/bus, migration 016) | reuse events/orders | buses have seats, routes, dates and passengers; events have a stock count. Separate, a change to one can't break the other |
| Seats in PostgreSQL with a **unique index over active seats**, plus a trip-row lock | Redis Lua like the flash sale | a bus has ~40 seats and modest traffic: the database alone can guarantee it, simply. Measured: the index alone prevents double booking |
| One lock order: trip, then booking | lock what you touch | the deadlock found in event cancellation (bug log #3) |
| Expired holds freed by the next hold (and "taken" ignores run-out holds) | a background job | correct even when the worker isn't running |
| Confirm without payment for now | payment in the same step | smaller steps; payment is its own step for bus and train |

## Outside services (shared HTTP client)

| Decision | Rejected | Why |
|---|---|---|
| One client for outside services ([httpClient.js](../server/src/lib/httpClient.js)): a timeout on every call, clear 502/503/504 codes | a bare `fetch` in each module | a provider that hangs must not hang our API; the page must be able to say *what* failed |
| Retry only GET/HEAD (or a POST the caller marks idempotent), with exponential backoff and jitter | retry everything | a booking POST that timed out may have succeeded: retrying it could book twice |
| Log one line per failed attempt, never headers or bodies | log the request | headers carry credentials, bodies carry passenger data |
| A 4xx is returned to the caller, not thrown | treat every non-2xx as an error | "no such train" (404) is an answer the caller handles, not an outage |

## "Train server errors" (investigated 2026-11-27)

There was no train provider in the code: Train used the events API through Vite's proxy. Causes found: the API restarts on every server-file change (`node --watch`) and the proxy then answered a bare 500; Docker Desktop stopping (every database call fails); the background worker not running. Fixes: the proxy answers `502 API_UNREACHABLE` with a clear message, `/api/health` reports the worker, and the shared HTTP client for the coming train provider. **No public train-booking API exists:** IRCTC sells e-tickets only itself or through licensed agents/partners, so the train module will sell the platform's own inventory and plug in a licensed provider later, answering `503` until one is configured (never invented availability).

## Frontend

| Decision | Alternatives | Why |
|---|---|---|
| `react-router-dom` | state-based views | real URLs, back button, deep links from emails |
| One API client with single-flight refresh | fetch in every page | one place for refresh, retries and errors |
| Session-over 401 codes mark the user signed out without refreshing | refresh on every 401 | a refresh can't revive a revoked session |
| Route guards as convenience only | — | the server enforces 401/403 anyway |
| Plain CSS, minimal styling for now (user's request) | Tailwind / a UI library | learning focus; styling in Phase 7 |
| Upcoming trips loaded inside `TripSearch` (`key = '<kind>:upcoming'`) before any search | preload trips in `loadCategory()`, or separate `upcoming` state | keeps the category transition fast, works on direct `/book/train` or `/book/bus` loads, and avoids stale seat counts after returning from a booking |
| "Ticket Slide into Wallet" confirmation overlay shown only on fresh bus/train confirmation (`BookingPage.jsx`) | replay on every visit to a confirmed booking, or adapt for events now | avoids nagging on page refresh; event confirmation in `CheckoutPage.jsx` will be designed separately later |
| Dark-navy theme as the single palette in `tokens.css` (with `color-scheme: dark`) | light theme, or a light/dark toggle | keeps one cohesive visual identity across pages, overlays, and animations with zero toggle state |
| Light + dark theme toggle (`lib/colorScheme.js`, `tokens.css` `[data-theme="dark"]`, muted `--art-*` in dark mode) | dark-only | lets visitors switch between light and dark in 1 tap from any page while keeping calm, muted event-card gradients in dark mode |
| `suggestCities()` returns all matching routes and services (scrollable list) instead of capping at 8 | keep `MAX_SUGGESTIONS = 8` | ensures every matching origin, destination, train, and bus operator is reachable when 10+ cities exist |
| `CitySearch` opens suggestions only when text is typed (`value.trim().length > 0`) | open on focus/click of an empty box | avoids popping up a dropdown before the user starts typing |
| `GuestOnly` and auth links preserve `state.from` (including query string) via `safeReturnTo()` + `sessionStorage` for Google OAuth | always redirect `GuestOnly` to `/` | ensures "Log in to book" and navbar log-in return the user to the exact trip/search/event page where they left off |
| Exclude unpaid `held`/`pending` ("Waiting for payment") holds from `My bookings` (`lib/myBookings.js`) | show unpaid holds in `Upcoming` or a separate `Pending` tab | keeps `Upcoming` strictly for confirmed/paid tickets (expired holds move to `Cancelled` after 10 minutes) |
| Floating frosted-glass pill navbar + wider desktop containers (`1400px` / `1240px`) in `App.css` | full-width bar + `1200px` / `1080px` containers | gives a sleek floating pill header over the home hero and reduces unused side margins on wide laptop/desktop screens |
| 4-box slot-reel `Splash` on every full page load (2.2 s min / 4.0 s max, tap/`Escape` skips) | once per tab via `sessionStorage`, or skip under `prefers-reduced-motion` | matches the agreed splash behaviour on every reload while never trapping the visitor |
| Event confirmation overlay in `CheckoutPage.jsx` (`mode: 'event'` in `BookingConfirmedModal` + `didTransitionToPaid()` guard) | replay on every paid `/checkout/:id` load, or build a separate modal | reuses the 3-stage "Ticket Slide into Wallet" animation (`Event Ticket` / `Lucky Draw` pill, `Order #id`, ticket numbers, `Booked` / `Tickets` / `Paid`) while only firing on a fresh `pending → paid` transition |
| Login-first gate (Redesign C): `/`, `/events`, `/events/:id`, `/book/:category`, and `/book/bus/trips/:id` moved inside `<RequireAuth />` (`App.jsx`), with `safeReturnTo()` stripping Google `/?login=…` callback params on `/` (`returnTo.js`) | keep browsing public and gate only holds/orders | sends signed-out visitors to `/login` with `state.from` (including query strings) and returns them to their exact destination after email/password or Google sign-in without replaying `/?login=…` callback params; admins still redirect to `/admin` via `Layout.jsx` |

## Testing

| Decision | Why |
|---|---|
| Real databases in tests (not mocks) | the bugs that matter here are concurrency bugs in Redis/PostgreSQL |
| Mutation testing for every protection | proves the tests can fail |
| Bulk-created sessions for the 300-user race | the race is about holds, not login speed |
| Pooled HTTP client in the race test | Windows refuses big bursts of new local connections; pools are realistic |

## Known limitations (accepted for now)

- Holds are lost if Redis loses its data.
- Lua scripts are single-Redis (no Cluster hash tags).
