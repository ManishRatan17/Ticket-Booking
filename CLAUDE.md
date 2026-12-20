# Flash-Sale Ticketing System — session handoff

Read this first. It is loaded automatically at the start of every Claude Code session, so a new
session can continue without re-reading the whole project. **Update "Where we are" at the end of
every step, in the same commit.** Details live in `docs/` — read only the doc you need.

## Where we are (updated 2026-12-17)

- **Event Confirmation Animation (Step 1) DONE (2026-12-09):** `lib/bookingConfirmed.js` (`toEventConfirmedProps`, `didTransitionToPaid`), `components/booking/BookingConfirmedModal.jsx` + `.css` (`mode === 'event'` with `Event Ticket` / `Lucky Draw` pill, `Order #id`, event name, ticket numbers, `Booked` / `Tickets` / `Paid` meta row, 320px/slide-geometry guards), and `pages/CheckoutPage.jsx` (`pending -> paid` transition guard from `pay()` / `payWithRazorpay()`, `:id`-change reset & unmount guards, `Done` -> `/orders`, `View E-Ticket` -> closes overlay). Tested in `bookingConfirmed.test.js` (7 tests) + 3 mutation checks.

- **project.txt requests (2026-11-29), agreed order 6 → 1 → 5 → 4 → 2 → 3:** (6) train animation waits for a full pass
  DONE (categories.js pass {passStartMs 350, passMs 2000}; transitionRun passEnded() from the train's animationiteration
  event + safety timer; CSS gap at the START of each pass; check:fullscreen asserts the train is off screen when the
  page opens). (1) My bookings DONE (lib/myBookings.js groupBookings → tabs; OrdersPage cards; TripBookingsList deleted).
  (5) Help & requests DONE (request cards, lib/supportRequests.js; GET /api/support/requests adds lastMessage + messageCount).
  (4) saved travellers DONE (migration 019 saved_travellers; modules/travellers/travellers.js GET/POST/DELETE /api/travellers;
  PassengerForm chips + "Remember" checkbox; Account page list). (2) bus sleeper + decks DONE (migration 020 berth_type +
  decks; labels L…/U… on two decks; seatDecks()/seatName() in lib/booking.js; one map per deck; admin form selects).
  (3) seat map DONE (user said YES to gender): seat map `occupant` = gender for CONFIRMED places only (repo seatOccupants);
  components/booking/SeatIcon.jsx (bed, sleeper + zzz, woman/man by shape + colour), lib/seatMap.js words. ALL project.txt
  items done. "Ask for more tickets" already existed (event page → support).
  (7, added later to project.txt) fare limits DONE (2026-11-30, option B): server/src/lib/fareLimits.js FARE_LIMITS_PAISE
  (event ₹1,00,000 · flight ₹50,000 · movie/train/bus ₹10,000) used by the events/bus/train schemas (train was ₹50,000);
  migration 022 = the same numbers as DB CHECKs (fare-limits.test.js compares); client copy lib/fareLimits.js (test
  imports the server file) → "Up to ₹…" hints + max on every fare box.
- **Admin console (2026-11-29), agreed plan:** (1) DONE: customers' bar = Home · Events · My bookings (no Trains/Buses);
  admins get AdminConsole (Layout.jsx: dark sidebar = ADMIN_SECTIONS in lib/navigation.js, top bar + account menu,
  no navbar/footer/picker); adminCanOpen() → any non-/admin, non-/account address redirects to /admin (Overview,
  AdminOverviewPage.jsx, GET /api/admin/overview in modules/admin/admin.overview.js). (2) DONE (2026-11-30) trip
  management: modules/admin/admin.trips.js (one module, KINDS table for bus/train: list ?status=upcoming|departed|cancelled,
  detail with bookings + passengers, POST …/cancel {reason} → lock trip then bookings, cancel all, refund paid ones
  'trip_cancelled' via refundOnCancel, requestRefund after commit; audited bus/train.trip.cancel); migration 021
  (cancel_reason + refund reason); pages AdminTripListPage (/admin/bus, /admin/train, ?add=1) + AdminTripDetailPage
  (/admin/:kind/trips/:id, danger zone), forms in components/admin/TripForms.jsx, lib/adminTrips.js; AdminTripsPage
  deleted (/admin/trips → /admin/bus). e2e: fill() handles textareas; responsive.mjs cancels a trip through the page.
  (3) DONE (2026-11-30): the city search with train names (option B). Server: GET /api/train/routes → each route has
  trains [{number,name,nextDeparture}], bus → operators (each once, soonest first, cancelled left out). Client:
  components/booking/CitySearch.jsx (ARIA 1.2 combobox, useDismiss, 44px options, --z-popover) replaces the datalists
  in TripSearchForm (card + home panel); rules in lib/citySuggestions.js (routes by city word-start; trains by name /
  number from 2 letters; To limited to the chosen From; all matching routes and services shown only once typed); a pick fills From AND To.
  e2e responsive.mjs "search suggestions" (320 keyboard, 1280 click/Escape/outside). NOTE: pages=… skips the
  interaction checks; run without it to include them.
- **User requests (2026-11-29), agreed plan:** (1) navigation + account section DONE (lib/navigation.js: shortcuts per
  role; components/AccountMenu.jsx; phone ☰ "Account" group; AccountPage = profile header + shortcut cards + Devices &
  security). (2) future dates only DONE (server/src/lib/indiaDate.js + schema refine on both searches → 400 query.date;
  client lib/booking.js todayInIndia/isPastTravelDate, date min, past links explained; admin datetime min = now). (3)+(5) DONE: trip cards (TripSearch.jsx: head = number badge + name + TripTimes with stations;
  train classes = aligned grid rows, 2 lines on phones), CategoryPage header with Icon, BackLink.jsx everywhere with
  resultsLink() (lib/booking.js; no navigate(-1)), booking summary sticky on lg. (4) city autocomplete with train names: DONE (see the admin console item above).
- **REDESIGN (2026-11-28) — the user APPROVED the "Premium travel" look: see design/README.md + design/premium-travel-preview.html.**
  The 8 try-out themes and Sketchbook (doodle) were judged boring/basic. Agreed order (each its own step, tests, docs, commit):
  (A) DONE: Premium travel is the site's look (base tokens in styles/tokens.css: navy --brand-*, amber --cta for the main
  button, Plus Jakarta Sans in styles/fonts.css; key 'premium', storage 'theme.v3'); the HOME PAGE already matches the
  preview (HomePage.jsx: hero + ticker + e-ticket, search panel = TripSearchForm variant="panel", 4 boxes with real trip
  counts, EventCard redesigned, trust row, column footer; lib/home.js = real numbers only). The try-out themes + 🎨
  picker were REMOVED (2026-11-29, user's choice B): one look, in tokens.css; no lib/theme.js, no themes.css.
  (B) DONE (2026-12-03): 4-box slot-reel splash (`Splash.jsx`, `lib/splash.js`) in dark navy theme on every full page load (portal, 2.2 s min / 4.0 s max while `/auth/me` runs; tap/Escape skips). Also switched the whole app + confirmation modal to the dark navy theme in `tokens.css`.
  (C) DONE (2026-12-17): login-first gate — `App.jsx` moved `/`, `/events`, `/events/:id`, `/book/:category`, and `/book/bus/trips/:id` inside `<RequireAuth />` (signed-out visitors redirect to `/login` with `state.from` and return after sign-in; signed-in users see the home page; admins redirect to `/admin` via `Layout.jsx`); `returnTo.js` strips Google `/?login=...` callback params on `/` (`returnTo.test.js`, 4 tests); `e2e/fullscreen.mjs` registers/signs in with a temporary customer account and deletes it afterwards, and `e2e/responsive.mjs` adds the `login-return` check.
  (D) Train/Bus pages list upcoming trips at once. Step 1 DONE (2026-11-30): from/to/date optional on GET /api/{bus,train}/trips
  (server/src/lib/tripListing.js: TRIP_FILTERS_SQL shared, no date = next 30 days, ≤ 50 soonest first, answer { trips, more });
  trip-listing.test.js. Step 2 DONE (2026-12-03): client "Upcoming" list grouped by day under the search (TripSearch.jsx
  uses lib/upcomingTrips.js groupByDay + dayLabel; e2e responsive.mjs "upcoming trips" check). Movies/Flights stay Coming soon (no backend: never invent data).
  Already done on the way: Sketchbook theme (595b291; now just one of the try-out themes).
- **Category animation (2026-11-28):** truly full screen (CategoryTransition + ComingSoon render into <body> via
  createPortal: the page's fade-in transform had boxed them into the 1080px column); 1.3 s min / 10 s max
  (TRANSITION_MIN_MS / MAX in lib/transitionRun.js). `npm run check:fullscreen` proves both (~1 min).
- **Responsive work (2026-11-28), agreed plan C (mobile-first where the layout lives + automatic checks):**
  (1) checker DONE: `npm run check:responsive` (e2e/responsive.mjs, 31 pages × 6 widths, report in
  e2e/.out/responsive/report.md; baseline 221 problems, six causes, in docs/10 "Responsive check");
  (2) shell + touch basics DONE (navbar + admin shell mobile-first: ☰ below lg 1024; breakpoints sm 480 / md 768 /
  lg 1024 / xl 1280 in tokens.css; admin grid `minmax(0,1fr)` + `align-content: start`; useDismiss (Escape / tap
  outside) for menu + picker; `pointer: coarse` block at the END of App.css (44 px `--tap-target`); every :hover rule
  inside `@media (hover: hover)`; 100dvh; viewport-fit=cover + safe areas). See docs/08 "Responsive layout".
  Checker: 221 → 39 → 0 problems.
  (3) page leftovers DONE: 0 problems on all 31 pages × 6 widths (admin-trips grid minmax(min(20rem,100%),1fr),
  fieldset min-inline-size 0, form-grid 1 col → 2 from 480, seats/swap 44 px on touch, ticket stamp wraps, badge 12 px).
  Responsive work COMPLETE. Rule for new CSS: mobile-first (min-width), tokens only, run check:responsive before committing.
- Themes: REMOVED 2026-11-29 (Premium travel is the only look; see docs/08 "Themes (removed)").
- Tests: **452 server + 131 client** + an end-to-end page run (16 checks; see docs/10), all passing, 0 skipped. Migrations up to **022** (dev DB migrated).
- **Backend features are complete.** Done, in order: auth (+Google), holds (Redis Lua), orders +
  payments (fake + Razorpay test mode), background jobs (BullMQ), waiting room, protection (rate
  limits, cap, Turnstile, honeypot), lucky draw, support inbox, bot strikes, admin side, load test
  (10,000 users → exactly 300 sold), email (Resend), refunds, daily housekeeping, admin audit log,
  cancelling an event.
- **Backend phase (2026-11-27), agreed plan:** (1) train-error fixes DONE (proxy 502 API_UNREACHABLE, worker in
  /api/health, lib/httpClient.js); (2) bus module DONE (modules/bus, docs/23); (3) train module DONE (modules/train, docs/24: TRAIN_PROVIDER local | external → 503/501); (4) payments for bus + train DONE
  (modules/booking-payments, docs/12 "Paying for bus and train bookings"). Backend plan complete.
  A booking with a fare is confirmed by PAYING (fake provider / Razorpay); free trips by the passenger details. Seats: DB-enforced one active booking per seat per trip.
- **Deploy (later):** — Railway recommended (Dockerfile ready, guide in
  `docs/21-deployment.md`). Needs the user's own accounts: Railway, Cloudflare Turnstile, Resend;
  then set the Razorpay webhook URL to the public site. Secrets go into Railway's settings, never into chat or git.
- Later / optional: Phase 8 scale-out, metrics, email verification, names on accounts.
- **Frontend (2026-11-27):** landing page with 4 categories, each opening with its own full-screen animation
  (components/transitions/, lib/transitionRun.js, route /book/:category). Train + Bus bookable (events → booking);
  Movie + Flight = full-screen ComingSoon (`available: false` in lib/categories.js). TrainLoader was removed.
  Committed. Browser checks: a CDP script driving headless Chrome (in the session scratchpad).
  The user designs the rest of the UI; only build the UI they ask for.
- **Design system (2026-11-28):** ALL colours/spacing/radii/shadows/motion are tokens in client/src/styles/tokens.css
  (no raw colour anywhere else: keep it that way). Text on gradients/scenes =
  `--on-gradient`; button text = `--on-primary`. Animations + Coming soon share SceneBackdrop (one scene, one livery).
  New pages: reuse .button/.card/.panel/.badge/.alert/.field and the tokens. See docs/08 "Design system".
- `project.txt` (repo root) is the user's own notes file: never commit or edit it.

## How the user wants to work (always)

1. When asked to do something: first reply with **a plan, the options with trade-offs, and a
   recommendation — then STOP** until the user says "continue" (or gives advice).
2. Small steps. After each: explain **what / how / why** in plain language (it's a learning project).
3. Mark every file **NEW / CHANGED / DELETED** in the summary.
4. Update `docs/` in the same change (status, API `09`, data `03`, tests `10` + mutation results,
   decisions `11`, the topic doc, test counts in `docs/README.md` and root `README.md`).
5. Tests for every feature, and **mutation-test** important protections (break it → a test must fail → restore).
6. Git: commit + push each finished step **by file name** (never `git add .`, never `.env`), with no
   `Co-Authored-By` line in commit messages, then explain the git commands used.
7. Never print secret values (Razorpay keys are in `server/.env`, git-ignored).

## Run it (PowerShell, from the repo root)

```powershell
docker compose up -d          # PostgreSQL 16 + Redis 7 (start Docker Desktop first)
npm run migrate               # apply new migrations to the dev database (the server does NOT migrate on start)
npm run dev                   # API :5000 (PORT in server/.env) + worker + website :5173 (proxies /api → 5000)
npm test                      # server (node:test, real DB) then client (Vitest)
npm run lint ; npm run build  # client lint + production build
npm run set-role -- you@example.com admin   # make an admin (then log out and in)
npm run check:fullscreen      # the category animation + Coming soon cover the whole screen at 4 widths; ≥ 1.3 s
npm run check:responsive      # every page at 6 widths on a separate test stack (:5099/:5199), ~15 min; -- "quick" for 3 widths
                              # options: -- "sizes=320,375;pages=home,event"
```

The user usually runs the app in a window titled "TicketBooking - npm run dev". Don't kill their processes.

## Gotchas that cost time before

- **Never edit source files with PowerShell Get-Content/Set-Content** (Windows PowerShell 5.1): it reads UTF-8 as ANSI and
  writes a BOM, garbling ☰ · → etc. Edit with the Edit tool or a node script (it happened once, repaired by hand).

- **Shell:** Windows. Bash heredocs with backticks/quotes break → write scripts to the scratchpad
  and run `node script.cjs`. Background node processes from Git Bash linger → use PowerShell
  `Start-Process` / `Stop-Process`.
- **Docker Desktop stops by itself sometimes:** start
  `C:\Users\Asus\AppData\Local\Programs\DockerDesktop\Docker Desktop.exe`.
- **No Prettier config** in this repo: never run Prettier (it rewrites whole files). Style: server
  = single quotes + semicolons; client = single quotes, no semicolons; long lines are fine.
- `git checkout -- file` writes CRLF; edit scripts matching LF text must normalise `\r\n` first.
- **Tests use their own DB** `ticketing_test` + Redis db 1 (`server/.env.test`; `pretest` creates
  and migrates it). Real Razorpay/Resend are switched off there. Jobs are off in tests (refunds run inline).
- A test must wait for its own in-flight work before failing (`Promise.allSettled`), or its cleanup
  races it and leaves data that makes the "last admin" tests skip.
- Test files that create admins take `holdWhileCreatingAdmins()` (test-support/admin-lock.js).
- Razorpay test mode: card `4111…` is refused (international). Use UPI `success@razorpay` or the
  Indian card `4100 2800 0000 1007` (any future date, any CVV, OTP 4–10 digits).
- The API runs under `node --watch`: ANY server-file edit restarts it (a few seconds of 502 API_UNREACHABLE).
  `/api/health` → `services.worker` shows whether the background worker is running.
- NEVER put backticks inside a bash `node -e "…"` string: bash runs them as commands. Use a script file.
- End-to-end page tests: run a SEPARATE API on the test DB (PORT=5099, .env + .env.test) and Vite (:5199,
  API_URL=http://localhost:5099), drive it with headless Chrome over CDP (Node's WebSocket); stop only those two
  ports afterwards; delete the run's users/trips (a leftover admin makes the 'last admin' tests skip).
- Lock order in payments: **order row, then event row**. Anything new that locks both must do the same (deadlock otherwise — measured).

## Map of the code

- `server/src/modules/` — auth, events (+ `events.cancel.js`), reservation (Redis Lua holds/stock),
  orders, payments (fake, razorpay, refunds), waiting-room, lottery, support, moderation, admin.
- `server/src/jobs/` — BullMQ queue, processors, housekeeping. `server/src/lib/` — audit, mailer, rate limits, shortCache.
- `server/migrations/001–022` · `server/test/` (one file per feature) · `server/test-support/` (fakes, helpers).
- `client/src/` — pages, api, components, hooks, lib (error texts, statuses). React 19 + Vite.
- `e2e/` — browser checks in headless Chrome (lib/browser.mjs = a tiny DevTools-protocol driver; run-test-stack.ps1
  starts/stops the :5099/:5199 test stack; responsive.mjs). Output in e2e/.out/ (git-ignored).
- `loadtest/` — k6 in Docker. `.github/workflows/test.yml` — CI. `server/Dockerfile` — deploy image.

## Map of the docs (`docs/`)

01 architecture · 02 tech stack · 03 data (tables, migrations, Redis keys) · 04 auth · 05 Google login ·
06 security · 07 tickets & holds · 08 frontend · 09 API reference · 10 testing (+ mutations, lessons) ·
11 decisions log · 12 orders, payments, refunds, cancelling · 13 background jobs · 14 waiting room ·
15 protection · 16 lucky draw · 17 support inbox · 18 bot strikes · 19 load testing · 20 admin side ·
21 deployment · 22 demo script · 23 bus booking · 24 train booking.
