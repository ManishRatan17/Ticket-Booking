# 08 · Frontend (React)

Everything lives in [client/src/](../client/src/). Styling is deliberately minimal for now (Phase 7).

## Pages and who may see them ([App.jsx](../client/src/App.jsx))

| URL | Page | Access | Backend used |
|---|---|---|---|
| `/` | [HomePage](../client/src/pages/HomePage.jsx) | signed in | `/api/health`, `GET /api/events` (lists events; with none, explains how to create some) |
| `/events` | [EventsPage](../client/src/pages/EventsPage.jsx) | signed in | `GET /api/events` |
| `/events/:id` | [EventPage](../client/src/pages/EventPage.jsx) | signed in | event, hold, my hold, release; waiting room: join, status, `queue/stream` (SSE) |
| `/book/:category` | [CategoryPage](../client/src/pages/CategoryPage.jsx) | signed in | `GET /api/{bus,train}/routes`, `GET /api/{bus,train}/trips`, `POST /api/train/trips/:id/holds` (`movie`/`flight` show Coming soon) |
| `/book/bus/trips/:id` | [BusSeatsPage](../client/src/pages/BusSeatsPage.jsx) | signed in | `GET /api/bus/trips/:id`, `POST /api/bus/trips/:id/holds` |
| `/login` | [LoginPage](../client/src/pages/LoginPage.jsx) | signed-out only | login, Google |
| `/register` | [RegisterPage](../client/src/pages/RegisterPage.jsx) | signed-out only | register → login |
| `/forgot-password` | [ForgotPasswordPage](../client/src/pages/ForgotPasswordPage.jsx) | signed-out only | forgot-password |
| `/reset-password#token=…` | [ResetPasswordPage](../client/src/pages/ResetPasswordPage.jsx) | anyone (link from email) | reset-password |
| `/checkout/:id` | [CheckoutPage](../client/src/pages/CheckoutPage.jsx) | signed in | `GET /api/orders/:id`, `POST /api/payments/{fake,razorpay}/:id`, `POST /api/payments/razorpay/:id/verify`, polls until settled, plays `BookingConfirmedModal` (`mode: 'event'`) on fresh `pending → paid` |
| `/support`, `/support/:id` | [SupportPage](../client/src/pages/SupportPage.jsx), [SupportRequestPage](../client/src/pages/SupportRequestPage.jsx) | signed in | ask the organisers (more tickets / question), my requests, the conversation |
| `/admin/events/:id` | [AdminEventPage](../client/src/pages/AdminEventPage.jsx) | admin | one event's live numbers; edit (name any time; price, time, waiting room before the sale) |
| `/admin/system` (was `/admin/jobs`, which redirects) | [AdminJobsPage](../client/src/pages/AdminJobsPage.jsx) | admin | the background worker: a green/red light, what it does, failed jobs with Retry |
| `/admin/restrictions` | [AdminRestrictionsPage](../client/src/pages/AdminRestrictionsPage.jsx) | admin | bot-strike restrictions with their evidence; lift, overturn, restrict by hand |
| `/admin/support` | [AdminSupportPage](../client/src/pages/AdminSupportPage.jsx) | admin | the support inbox: reply, approve, decline, close |
| `/orders` | [OrdersPage](../client/src/pages/OrdersPage.jsx) | signed in | `GET /api/orders` (ticket numbers for paid orders, "pay now" for pending ones) |
| `/account` | [AccountPage](../client/src/pages/AccountPage.jsx) | signed in | sessions, delete session, logout-all |
| `/admin/users` | [AdminUsersPage](../client/src/pages/AdminUsersPage.jsx) | admin | list users, change role |
| `/admin/events` | [AdminEventsPage](../client/src/pages/AdminEventsPage.jsx) | admin | create event (optionally with a waiting-room rate), list events |
| `/admin/jobs` | [AdminJobsPage](../client/src/pages/AdminJobsPage.jsx) | admin | `GET /api/admin/jobs` every 5 s, `POST /api/admin/jobs/:id/retry` |
| anything else | NotFoundPage | anyone | — |

The [Layout](../client/src/components/Layout.jsx) wraps every page: nav bar (Events · Log in/Register, or My orders, your email → Account, Log out; admins also see Users, Manage events and Jobs) and the Google sign-in result message.

## How data flows

```
Page  ──► useAuth() / api/events.js / api/admin.js ──► api/client.js api() ──► fetch('/api/…')
 shows    (one function per endpoint)                    JSON in/out, refresh on 401,     cookies go
 ApiError                                                 errors → ApiError               automatically
```

### The API client — [api/client.js](../client/src/api/client.js), the only `fetch()` in the app

1. Sends/receives JSON. **Never touches a token**: both are HttpOnly cookies the browser sends by itself.
2. **401 `AUTH_REQUIRED` or `TOKEN_EXPIRED`** → `POST /api/auth/refresh` once → retry the request once (never loops).
3. **One refresh at a time:** if several requests expire together they share one refresh (`refreshInFlight`). Several parallel refreshes with one cookie would trip the server's "two tabs" protection.
4. **409 `REFRESH_CONFLICT`** (another tab just refreshed) → wait 250 ms and carry on: the new cookies are already arriving in this browser.
5. **401 that means the session is over** (`SESSION_REVOKED`, `SESSION_EXPIRED`, `INVALID_TOKEN`, `REFRESH_TOKEN_REUSED`), or a refresh that fails → tell `AuthProvider` "signed out" (no pointless refresh). A wrong password (`INVALID_CREDENTIALS`) is just an error.
6. Errors become `ApiError { status, code, message, details, retryAfterSeconds }` (`retryAfterSeconds` from the `Retry-After` header on 429).

### Auth state — [auth/AuthProvider.jsx](../client/src/auth/AuthProvider.jsx)

Holds `{ status: 'loading' | 'signed-in' | 'signed-out', user }` and `login`, `register` (= register then login), `logout`, `logoutAll`, `reload`. On page load it calls `/api/auth/me` (the API client refreshes if needed). It listens for "session ended" from the API client. It stores the **user object** (id, email, role) — display data, not a secret.

### Route guards — [auth/guards.jsx](../client/src/auth/guards.jsx)

`RequireAuth` (→ `/login`, remembering where you were via `currentPath(location)`), `RequireAdmin` (→ `/`), `GuestOnly` (redirects signed-in users via `safeReturnTo(location.state?.from)`). **They are convenience, not security**: anyone can bypass the browser; the server answers 401/403 regardless.

### Login-first gate (Redesign C)

Every browsing and booking route (`/`, `/events`, `/events/:id`, `/book/:category`, `/book/bus/trips/:id`, `/book/:kind/bookings/:id`, `/checkout/:id`, `/orders`, `/account`, `/support`, `/support/:id`) sits inside `<RequireAuth />` in [App.jsx](../client/src/App.jsx); only `<GuestOnly />` (`/login`, `/register`, `/forgot-password`), `/reset-password`, and `*` (`NotFoundPage`) are reachable while signed out.

- **Signed-out redirect & return:** `RequireAuth` sends signed-out visitors to `/login` with `state={{ from: currentPath(location) }}` (preserving pathname and query string, e.g. `/book/train?from=…&to=…&date=…`). After signing in or registering (`LoginPage` also forwards `location.state` to `/register`), or if an already signed-in user hits a `GuestOnly` route, the app returns to `safeReturnTo(location.state?.from)`.
- **Google OAuth return & callback cleanup:** [GoogleButton](../client/src/components/GoogleButton.jsx) saves `location.state?.from` in `sessionStorage` (`auth.returnTo`) before leaving for Google, and `GoogleResult` in [Layout.jsx](../client/src/components/Layout.jsx) consumes it on `/?login=google`. In [lib/returnTo.js](../client/src/lib/returnTo.js), `safeReturnTo()` blocks external/protocol-relative/auth URLs and strips Google `/?login=…` callback query params on `/` while keeping normal query strings on other routes.
- **Admin isolation:** signed-in admins opening any route outside `/admin…` and `/account` are redirected to `/admin` by `Layout.jsx` (`adminCanOpen()`).

## Validation and error messages

- [lib/validation.js](../client/src/lib/validation.js) mirrors the server's rules for **instant feedback** (email format, 10–128 characters, not the email, confirmation matches). The server stays the authority (it alone has the common-password list); its `details` are shown under the right field by `fieldErrors()` in [lib/errorMessages.js](../client/src/lib/errorMessages.js).
- `errorMessage()` turns codes into sentences (e.g. `LAST_ADMIN` → "This is the only admin left…"); `SOLD_OUT` and `RATE_LIMITED` keep the server's message because it contains a number.

## Countdowns that don't trust the user's clock

[lib/serverClock.js](../client/src/lib/serverClock.js) + [hooks/useCountdown.js](../client/src/hooks/useCountdown.js):

```
offset      = serverTime − this device's time when the response arrived
server now  = Date.now() + offset
seconds left = expiresAt − server now
```

A laptop 3 minutes fast or 10 minutes slow still shows 5:00 for a new hold (unit-tested). `useCountdown` keeps only "now" in state (ticks every second) and **computes** the seconds left during render; when it reaches 0 it calls back — the event page then asks the server, which releases the expired hold and says so.

## The event page in detail

1. Loads the event and (if signed in) your hold, in parallel.
2. Not on sale → "On sale in 0:42:10" (reloads when it reaches 0).
3. Signed out → "Log in to hold tickets" (login returns you here).
4. Choose 1–`min(4, available)` → **Hold tickets** → "You're holding N tickets. Hold expires in 4:59" + **Release tickets**.
5. `SOLD_OUT` / `HOLD_EXISTS` → message, then reload the real stock and your real hold.
6. Hold expires → "Your hold expired and the tickets went back on sale."
7. **Waiting room** (events with `admissionPerSecond`, Phase 4): signed out → "Log in to join the queue"; signed in → [WaitingRoom](../client/src/components/WaitingRoom.jsx) ("Join the queue", then "You're #N of M in line", kept live by [useQueueStatus](../client/src/hooks/useQueueStatus.js): Server-Sent Events, falling back to polling every 2 s); admitted → "It's your turn! Choose your tickets within 9:58" + the hold form. Details: [14-waiting-room.md](14-waiting-room.md#the-queue-screen-step-4c).
8. **Protection** (Phase 5): the quantity list offers only what you may still buy (`purchase: { bought, limit }`), "You've bought the maximum of 4 tickets" at the limit; joining the queue shows the "are you a person?" widget ([TurnstileWidget](../client/src/components/TurnstileWidget.jsx), [useHumanCheck](../client/src/hooks/useHumanCheck.js)), as does the register page (plus a hidden honeypot field). Details: [15-protection.md](15-protection.md).
9. **Lucky draw**: [LuckyDrawPanel](../client/src/components/LuckyDrawPanel.jsx) shows the draw (entered, odds, "You won!", "Not this time", closed) and, after the draw, the seed, your draw number and a "Verify the draw in my browser" button ([lib/verifyDraw.js](../client/src/lib/verifyDraw.js), Web Crypto). A winner gets the hold form for lucky-draw tickets (max per winner). My orders marks lucky-draw orders. Details: [16-lucky-draw.md](16-lucky-draw.md).
10. **Restricted accounts**: [RestrictionBanner](../client/src/components/RestrictionBanner.jsx) on every page ("Unusual, automated activity was detected … booking paused until … appeal"), from `user.restriction` (login and `/me`). A refused booking with `ACCOUNT_RESTRICTED` reloads "who am I" so the banner appears at once. Help offers "Appeal" while restricted. Details: [18-bot-strikes.md](18-bot-strikes.md).
11. **Admins**: the nav shows only admin pages (Manage events · Support inbox · Restrictions with a "2 new" badge · Users · System); the event page tells an admin they can't buy; `/support` sends admins to the inbox. Details: [20-admin-side.md](20-admin-side.md).

### Event checkout (`/checkout/:id`)

[CheckoutPage.jsx](../client/src/pages/CheckoutPage.jsx) supports both Razorpay test mode and the built-in fake provider, polling `/api/orders/:id` until the webhook/verification settles the order. Right when `pay()` or `payWithRazorpay()` transitions an order from `pending` to `paid` (checked via `didTransitionToPaid()` in [lib/bookingConfirmed.js](../client/src/lib/bookingConfirmed.js), tested), it opens [BookingConfirmedModal.jsx](../client/src/components/booking/BookingConfirmedModal.jsx) with `mode="event"` and props from `toEventConfirmedProps(order, userEmail)` — displaying the `Event Ticket` (or `Lucky Draw` when `order.pool === 'lottery'`) pill, `Order #${order.id}`, event name, ticket numbers (`#1, #2`), and the `Booked` (date in India) / `Tickets` / `Paid` meta row in the 3-stage Slide into My Trips Wallet animation (`Done` → `/orders`, `View E-Ticket` → closes the overlay). Refreshing an already-paid `/checkout/:id` page or letting the countdown expire never opens the overlay.

## Design system: one visual identity

One premium platform with four categories, not four websites. **All colours live in one file,** [styles/tokens.css](../client/src/styles/tokens.css) (loaded first, by `index.css`); no other CSS or JSX file contains a raw colour (checked: 0).

| Tokens | What |
|---|---|
| Palette | brand indigo → violet, neutrals (slate), success / warning / danger, gold |
| Roles | `--page`, `--surface`, `--text`, `--muted`, `--border`, `--primary`, `--link`, `--focus-ring`, `--brand-gradient`, `--brand-line` (pages use these, not the palette) |
| Type, space, shape, depth, motion | `--font-sans`, `--text-xs … --text-display`, `--space-1 … 7`, `--radius-sm … pill`, `--shadow-sm / md / lg`, `--ease-out`, `--duration-fast / base / slow` |
| Category accents | `--accent-train / bus / movie / flight` (+ `-soft`): only a recognition aid (card icon tile, top bar, badge) |
| **The scene** | `--scene-*`: one environment and one livery for every animation |

**The shared scene.** [SceneBackdrop](../client/src/components/transitions/SceneBackdrop.jsx) draws the same twilight sky in the brand's colours, stars, a glow on the horizon, two ranges of hills and the ground (`--scene-horizon` high), for **all four animations and both Coming soon pages**. Each category only adds its moving objects: the train and its rails, the bus on its road, the curtains and open-air screen, the clouds and plane. Every vehicle wears one livery (white body, brand stripe, dark glass). The SVG drawings use tokens directly (`fill="var(--scene-object)"`: browsers resolve CSS variables in SVG presentation attributes; checked in Chrome).

Shared building blocks (CSS classes in `App.css`, built only from light + dark tokens in `tokens.css`, toggled via `Layout.jsx` and persisted in `localStorage` via [lib/colorScheme.js](../client/src/lib/colorScheme.js) — defaulting to dark, with muted event-card gradients in dark mode): `.button` (+ `-secondary`, `-small`, `-danger`), `.card`, `.panel`, `.badge` (+ `.badge-alert` for counts that need attention: fixes a clash where the account page's "This device" badge showed in alert red), `.alert-*`, `.field`, `.stat`, tables; plus the React components `Splash`, `SceneBackdrop`, `CategoryTransition`, `ComingSoon`, `Alert`, `FormField`. **A new page uses these and the tokens; never a raw colour.**

- **Splash screen** ([Splash.jsx](../client/src/components/Splash.jsx), [lib/splash.js](../client/src/lib/splash.js)): on every full page load, a `createPortal` overlay spins 4 vertical slot reels (`BUS`, `TRAIN`, `MOVIES`, `PLANE`) in the active theme for at least `2.2 s` while `/auth/me` settles (`4.0 s` max); the `"Tap or press Esc to skip"` hint is hidden and skipping is blocked until `/auth/me` finishes loading.

## Themes (removed 2026-11-29)

Nine try-out themes (Twilight Indigo, Midnight Neon, Aurora Glass, Sunset Coral, Emerald Fresh, Graphite Mono, Comic Pop, Anime Sakura, Sketchbook) and a 🎨 picker let the user compare looks on the real pages (2026-11-28). The user chose **Premium travel** (below) and asked for the picker to go: the picker, the theme switch, the try-out themes, Sketchbook's handwriting font and Sakura's petals were removed. There is **one look**, in `styles/tokens.css`. (Everything is still in the git history: commits 595b291 and earlier.)

## The site's look: "Premium travel" (2026-11-28)

The user's choice, approved from a one-page preview: [design/](../design/README.md) holds the preview, its screenshots and every design decision. It is the **base design tokens** (`styles/tokens.css`): the site's one and only look.

- **Colours:** deep navy (the `--brand-*` scale) + **one amber accent** for the call to action (`--cta`: the main button of a page, amber with dark text); secondary buttons are soft navy. White surfaces on `--canvas`.
- **Type:** Plus Jakarta Sans, self-hosted (`assets/fonts/`, SIL OFL, `styles/fonts.css`), tight heading letter-spacing.
- **Logo & floating pill navbar:** a rounded ticket mark + `Flash-Sale Tickets` inside a centered frosted-glass pill (`backdrop-filter: blur(16px)`) floating over the top of the home hero, with inline links, circular account/menu buttons, and the theme toggle on the extreme right (`1400 px` container max-width on the home page, `1240 px` on inner pages). **Icons:** [Icon.jsx](../client/src/components/Icon.jsx), line icons on a 24px grid.
- **Home page** ([HomePage.jsx](../client/src/pages/HomePage.jsx)), as in the preview: a full-width navy hero (dotted routes with a flying plane, a live pill, the headline with a **word ticker** Trains → Buses → Movies → Flights, three facts; on laptops a floating e-ticket illustration), the **search panel** floating over it (category tabs; Movies and Flights marked Soon; From ⇅ To, date, class, amber Search → `/book/{train|bus}?from&to&date[&class]`), the **four category boxes** (each opens its full-screen animation), **On sale now**, a trust row.
- **Real numbers only** ([lib/home.js](../client/src/lib/home.js)): the live pill counts sales that are on and not sold out ("2 sales live now", or "Fair queues, no bots"); each box shows the real upcoming trips from `GET /api/{train|bus}/routes`; event cards show the real % sold. The preview's sample figures (reviews, "people booking right now") were left out: never invent data.
- **Event cards** ([EventCard.jsx](../client/src/components/EventCard.jsx), home and events page): a picture header (one of four, always the same for an event), the sale date and a status pill, the name, a "% sold" bar, the price and a button; the whole card is one link.
- **Search form** ([TripSearchForm.jsx](../client/src/components/booking/TripSearchForm.jsx), home and both booking pages): boxed fields with an icon and the label inside; the input fills the box (one 44px+ tap target); the swap button sits between From and To.
- **Footer:** navy, in four columns (brand · Book · Account · Help).

## The From / To suggestions: train names as you type (2026-11-30)

The From and To boxes of every search form (the home page panel and the Train / Bus pages) are [CitySearch](../client/src/components/booking/CitySearch.jsx) boxes, which replaced the browser's `<datalist>` (it showed city names only, looked different in every browser, and hardly worked on phones).

- **What it offers** ([lib/citySuggestions.js](../client/src/lib/citySuggestions.js), tested): **routes** ("Pune → Mumbai · 3 trips", with the trains on it underneath: "12124 Deccan Queen, 11008 Deccan Express +1 more") whose city starts with what was typed (the start of any word: "mum" finds Navi Mumbai); and, from 2 letters on, **trains** found by name ("deccan") or the start of their number ("121"), each with its route and next day ("Mumbai → Pune · next 3 Dec"). Buses suggest their **operators** the same way. The To box only offers routes from the chosen From city (when it's one we know). All matching routes and services are shown in the scrollable list (`min(26rem, 60vh)`).
- **Choosing a suggestion fills From AND To** (a route or a train is both places). Any other text can still be typed and searched.
- **How it's used:** suggestions appear only once text is typed in the box (focusing or clicking an empty box keeps it closed). ↓ / ↑ move, Enter picks (without sending the form), Escape or Tab closes; a tap picks, a tap outside closes (`useDismiss`). The box follows the ARIA 1.2 combobox pattern (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, a `listbox` of `option`s) and a hidden live line says "5 suggestions" for screen readers.
- **Looks:** a list under the box, as wide as the box, on the `--z-popover` layer; each suggestion is at least 44 px tall (`--tap-target`); long names wrap. Data: `GET /api/{train|bus}/routes`, which lists each route's trains / operators ([09](09-api-reference.md)).

## The train and bus pages, organised; real back links (2026-11-29)

- **Category page:** "← Home", then a header with the category's icon, its name and one line; the search panel; either the matching trips or (before any search) the **Upcoming** trips for the next 30 days grouped by travel day in India (`Today`, `Tomorrow`, `Thu 3 Dec`, …; [lib/upcomingTrips.js](../client/src/lib/upcomingTrips.js), tested).
- **Trip cards** ([TripSearch.jsx](../client/src/components/booking/TripSearch.jsx)): a header with the train number (or bus number) as a small badge and the name (or operator), and the times: departure and arrival with their stations under them and the journey length on the dotted line between. **Trains** then list their classes as aligned rows: class · fare · a "N left" chip · travellers + Book (on phones each row is two lines: class and fare, then seats and the buttons). **Buses** put who · times · price and seats left · Choose seats on one line from 768px.
- **Back links** ([BackLink.jsx](../client/src/components/BackLink.jsx)): one style, at the top of every inner page, and always a **real address**, never the browser's history (empty after a shared link or a refresh, where "back" used to do nothing or leave the site). Category → Home; the bus seat page → the results for that trip's route and day; the booking page → those results while booking, My bookings once it's done. `resultsLink()` ([lib/booking.js](../client/src/lib/booking.js), tested) builds the results address from the trip (a day that has passed → the category page).
- **Booking page:** the trip summary stays in view beside the form on laptops (sticky); trains say "Release berths". Right when a bus or train booking is confirmed (after payment, or after passenger details on a free trip), [BookingConfirmedModal.jsx](../client/src/components/booking/BookingConfirmedModal.jsx) plays the full-screen "Ticket Slide into Wallet" animation with dynamic trip/seat/passenger/amount details ([lib/bookingConfirmed.js](../client/src/lib/bookingConfirmed.js), tested); refreshing the page afterwards does not replay it.
- *Checked on every responsive run: the seat page and both booking pages, opened directly, have a back link to exactly that trip's results, and following it shows the trip.*

## Future dates only (2026-11-29)

You can't book a journey in the past. **In the browser:** the travel-date box starts at today in India (`min`); a typed past date stops the search with "That date has passed. Choose today or a later date."; a link or bookmark with a past date shows that message instead of searching. **On the server:** both searches refuse a date before today in India (`400`, field `query.date`), so it can't be bypassed; a trip that has departed can't be held or cancelled (`409`, as before); an admin can't create a trip that departs in the past (`400`, as before), and the admin form's date-and-time boxes start at now. "Today" is always a calendar day in India ([server/src/lib/indiaDate.js](../server/src/lib/indiaDate.js), [lib/booking.js](../client/src/lib/booking.js)), whatever time zone the server or the device is in.

## Saved travellers (2026-11-29)

The passenger form remembers people. Under the form, **"Remember these travellers for my next booking"** is ticked by default; once the details are accepted, the passengers are saved to the account (`POST /api/travellers`; a failure there never touches the booking). Next time, the form starts with **"Fill from saved travellers"**: one chip per person (name, age, F/M/O); a tap fills the next empty row, and someone already in the form is no longer offered ([lib/savedTravellers.js](../client/src/lib/savedTravellers.js), tested). The **Account** page lists them under "Saved travellers", each with **Remove**. Private: nobody else can see or delete them.

## Help & requests (2026-11-29)

`/support` ([SupportPage.jsx](../client/src/pages/SupportPage.jsx)): **My requests** as cards, and **Ask the organisers** beside them (on laptops; below on phones). Each card says where the request stands in plain words, whose turn it is ([lib/supportRequests.js](../client/src/lib/supportRequests.js), tested): *Waiting for the organisers* / *The organisers replied* (your turn: a highlighted card) / *Approved* / *Declined* / *Closed*, then what it is about (kind, extra tickets, event), the **latest message** with who wrote it ("You:" / "Organisers:"), when, and how many messages. Order: replies waiting for you, then requests waiting for the organisers, then finished ones; newest first in each. The whole card opens the conversation. (The event page still links here when you reach the ticket limit: "Ask the organisers for more", with the form filled in.)

## My bookings (2026-11-29)

`/orders` ([OrdersPage.jsx](../client/src/pages/OrdersPage.jsx)): bus, train and event bookings together, in tabs **Upcoming · Past · Cancelled** (the tab is in the address, `?tab=past`; a count shows when it isn't zero). [lib/myBookings.js](../client/src/lib/myBookings.js) (tested) sorts them: upcoming = **confirmed** trips not yet departed and **paid** event tickets (unpaid `held` / `pending` "Waiting for payment" holds are excluded so Upcoming only shows confirmed tickets), soonest trip first; past = confirmed departed trips ("Travelled"); cancelled = cancelled, expired or failed; past and cancelled newest first. Each **card**: the type icon in its colour, Bus · operator / Train · number and name / Event, the route or event, the date and time (trips) or booking date (events), seats / class, travellers and PNR / tickets and their numbers, a status pill, the price, refunds spelled out, and the next step (**View ticket**, **View event**). The whole card opens the booking; the three lists load in parallel and one that fails doesn't hide the others. (The old one-line list, TripBookingsList.jsx, was deleted.)

## The admin console (2026-11-29)

Admins get **their own interface** (`AdminConsole` in [Layout.jsx](../client/src/components/Layout.jsx)): a dark navy sidebar with the console's sections (Overview · Events · Bus trips · Trains · Support inbox · Refunds · Restrictions (with its "new" badge) · Users · System · Audit log; a row of tabs that scrolls sideways on phones), a slim top bar with the account menu, and the page. No customer navbar, booking boxes, search panel, footer or theme picker.

- **They never see the booking side:** any address outside `/admin…` and `/account` sends an admin to the **Overview** (`adminCanOpen` in [lib/navigation.js](../client/src/lib/navigation.js), tested); after logging in they land there. The server already refuses bookings from admins (403); now the screen matches.
- **Overview** (`/admin`, [AdminOverviewPage.jsx](../client/src/pages/AdminOverviewPage.jsx)): real counts from `GET /api/admin/overview`, refreshed every 15 s: sales open (and coming up), upcoming bus trips and trains, bookings confirmed today (event · bus · train), and **Needs attention** (refunds waiting, support requests open, new automatic restrictions; "All clear" when there are none). Quick actions: Create an event, Add a bus trip, Add a train.
- *Checked on every responsive run: an admin opening Home, Events, an event, Trains, a bus seat map, My bookings or Help lands on /admin; the console has its sidebar and no navbar or booking parts; the account page still opens.*

## Navigation and the account section (2026-11-29)

The bar holds the **shortcuts**; everything about "me" is in the **account menu** ([lib/navigation.js](../client/src/lib/navigation.js), tested).

| Who | Shortcuts in the bar | Account menu |
|---|---|---|
| customer | Home · Events · My bookings (trains and buses: the home page's boxes and search) | signed in as (email, Customer, member since) · My bookings · Account & devices · Help & requests · **Log out** |
| admin | (none: admins have the console, below) | Admin console · Account & devices · **Log out** |
| signed out | Home · Events + Log in · Register | (none) |

- **Laptops** ([AccountMenu.jsx](../client/src/components/AccountMenu.jsx)): the avatar and name (the part of the email before the @) with ▾ open a panel; it closes on Escape (focus back on the button), a tap outside, or a new page. **Phones:** the ☰ panel shows the shortcuts, then an "Account" group with the same pages and Log out.
- **Account page** (`/account`): a profile header (avatar, name, email, Customer/Admin, member since), shortcut cards (My bookings, Help & requests; for admins the console), and **Devices & security** (every signed-in device with Sign out, then Sign out everywhere).
- *Checked in the browser on every responsive run: the phone menu's Account group, and the account menu opens on screen with the right items and closes on Escape (focus returns) and on a tap outside.*

## Responsive layout (phones → wide screens)

One design for every screen; the layout adapts, nothing is a separate phone version. Checked by `npm run check:responsive` (every page at 320 / 375 / 768 / 1024 / 1280 / 1920 px: [10-testing.md](10-testing.md#responsive-check-e2eresponsivemjs)).

| Rule | How |
|---|---|
| **Mobile-first, standard breakpoints** | base styles are for phones; wider screens add `@media (min-width: …)`: **sm 480 · md 768 (tablets) · lg 1024 (laptops) · xl 1280** (listed in tokens.css: CSS variables can't be used in media queries). Older `max-width` rules in page sections are converted as those pages are touched |
| **Navigation** | below lg: ☰ opens the links as a panel under the bar (each a 44px row; scrolls if a sideways phone is short). It closes on a link, **Escape** (focus returns to ☰) or **a tap outside** ([useDismiss](../client/src/hooks/useDismiss.js) → [lib/dismiss.js](../client/src/lib/dismiss.js), shared with the theme picker). From lg the links sit in the bar |
| **Admin area** | below lg: the admin pages are a row of tabs that scrolls sideways; from lg a sidebar. The grid column is `minmax(0, 1fr)`: with a plain `1fr` the column grew to the tab row's width and the whole admin area was ~1,000px wide on a phone |
| **Touch screens** (`pointer: coarse`) | every control at least 44×44px (`--tap-target`): buttons, inputs, selects, `summary`, text-style buttons, links on their own line, checkbox labels, footer links, menu rows. Inputs are 16px (iPhones zoom into smaller ones). Mouse layouts stay compact |
| **Hover** | hover effects only where a mouse can hover (`@media (hover: hover)`): on a touch screen they stick after a tap |
| **Page details** | headings wrap very long words (`overflow-wrap: break-word`); grids of cards use `minmax(min(20rem, 100%), 1fr)` so a column is never wider than a phone; a `<fieldset>` gets `min-inline-size: 0` (by default it won't shrink below its content); forms are one column on phones, two from sm; the ticket's status stamp moves under the route on a narrow phone; bus seats and the swap button are 44 px on touch screens; no text under 12 px |
| **Phone edges** | `viewport-fit=cover` + `env(safe-area-inset-*)`: the bar, page, footer, the 🎨 button, the animation captions and Coming soon's button keep clear of notches and the home bar; the shell uses `100dvh` (the visible height, without the browser's bars) |

## The app shell and page styles

Every page sits in one shell ([Layout.jsx](../client/src/components/Layout.jsx)): a **sticky navbar** (brand mark, pill-style links, an avatar chip, Log out; a ☰ menu on phones), the page (a subtle fade-in, off for reduced motion), and a footer. **Admin pages** (`/admin/…`) get a **sidebar** with all ten admin links; the top bar shows a single "Admin" link.

| Building block (App.css, tokens only) | Used for |
|---|---|
| `.page-header`, the first `h1` of a page | page titles with a subtitle |
| `.event-grid` / `.event-card` ([EventCard](../client/src/components/EventCard.jsx)), `.availability` | events and "On sale now": status pill, price, how full |
| `.event-hero`, `.purchase-card` | the event page: a gradient hero, then holding / checkout / the waiting room in one card |
| `.table` / `.admin-table` | every table: header row, hover, rounded card |
| `.stat-row` / `.stat` | live numbers as cards |
| `.pill` (`--success / --warning / --danger / --info`), `.badge` | statuses |
| `.empty-state`, `.skeleton` | nothing yet; loading placeholders |
| plain `<ul>` in a page, plain forms in a page | automatically a card of rows / a card of readable width |
| plain `<button>` | automatically the primary button |
| `section.card` (login, register, password pages) | a brand panel appears beside the form (CSS `:has()`) |
| `.thread` | support conversations as chat bubbles |

*Checked with a screenshot tour of all 28 pages (desktop and phone; no sideways scrolling anywhere), and the end-to-end run (17 checks, including the flash sale: event page → hold → checkout → pay → ticket numbers).*

## Bus and train booking pages

| Page | What it does |
|---|---|
| `/book/bus`, `/book/train` | the search (from / to with suggestions, see "The From / To suggestions" above; a swap button, the travel date, a class for trains) and the trips found. The search lives in the URL (`?from=…&to=…&date=…&class=…`): back button and shared links work |
| `/book/bus/trips/:id` | the **seat map**: rows with the aisle in the middle (`seatRows()`), free / yours / taken, up to 6 seats, the total, "Hold N seats for 10 minutes" |
| train results | each class: fare, berths left, a travellers picker (1–6) and **Book** (the server allocates the berths) |
| `/book/{bus|train}/bookings/:id` | one page for both: steps (Seats/Class → Passengers/Travellers → Payment → Confirmed), the hold countdown on the server's clock, the passenger form, the payment panel (the fake provider, or Razorpay when the server has it; the page asks the server until the payment is decided), then the ticket (PNR for trains) and **Cancel** (a paid booking is refunded) |
| `/orders` "My bookings" | bus, train and event bookings as one list of cards in three tabs (see "My bookings" below) |
| `/admin/bus`, `/admin/train` | admins list trips (Upcoming / Departed / Cancelled: sold of all, bookings, money kept) and add them (`?add=1` opens the form); [AdminTripListPage.jsx](../client/src/pages/AdminTripListPage.jsx), the forms in [components/admin/TripForms.jsx](../client/src/components/admin/TripForms.jsx) |
| `/admin/{bus\|train}/trips/:id` | one trip: its numbers, every booking with its passengers, and **Cancel this trip** (a reason, a confirm, then every paid booking is refunded); [AdminTripDetailPage.jsx](../client/src/pages/AdminTripDetailPage.jsx), words in [lib/adminTrips.js](../client/src/lib/adminTrips.js) (tested) |

Built from shared pieces ([components/booking/](../client/src/components/booking/): `TripSearch`, `TripSearchForm`, `BookingSteps`, `PassengerForm`, `PaymentPanel`, `BookingTicket`, `TripBookingsList`), one API client for both kinds ([api/bookings.js](../client/src/api/bookings.js): `bookingApi('bus' | 'train')`), pure helpers ([lib/booking.js](../client/src/lib/booking.js), tested), and only the design tokens (0 raw colours). Retried clicks are safe: each hold sends an Idempotency-Key kept until it succeeds.

*Tested: [booking.test.js](../client/src/lib/booking.test.js) (seat-map layout, passenger checks, durations, "tomorrow in India"), and **end to end through the real pages** in headless Chrome against a separate API on the test database (:5099) and Vite (:5199), never the development data: the admin adds a bus trip and a train through the forms; a customer opens Bus through its transition, searches, picks 2 seats, gives passengers, pays, sees "You're booked!"; books a train (class, 2 travellers) and gets a PNR; sees both in My bookings; cancels the paid bus booking → refunded; the seat map fits a phone (14 checks). The end-to-end run found a real bug the unit tests couldn't: the bus confirm needs each passenger's seat, and the shared form didn't send it.*

## Landing page and category transitions

The home page shows four booking categories (Train, Bus, Movie, Flight, [lib/categories.js](../client/src/lib/categories.js)). A click opens that category's **own full-screen animation** while its data loads, then its page `/book/:category` ([CategoryPage.jsx](../client/src/pages/CategoryPage.jsx)).

- **Train and Bus are bookable:** their page lists what's on sale, and each event leads to the real booking flow (hold → checkout → pay). The backend has no categories yet, so both load the events list: `loadCategory()` is the one place to change.
- **Movie and Flight are "Coming soon"** (`available: false`): same card, plus a badge and "Take a peek". After their transition, a full-screen [ComingSoon](../client/src/components/ComingSoon.jsx) page: "We're building something exciting!", an animated construction scene (Movie: sweeping spotlights, a snapping clapperboard, a rolling hazard-stripe film strip; Flight: a crane lowering the tail fin onto an airliner, welding sparks, drifting clouds), a progress bar and **Back to Home**. No booking, no data loaded.

| Rule | How |
|---|---|
| Loading starts at the click | [transitionRun.js](../client/src/lib/transitionRun.js) calls `load()` at once, while the animation plays |
| At least **1.3 s** of animation | the page opens only when the minimum has passed **and** the data is there; until then the scene keeps playing (`TRANSITION_MIN_MS` / `TRANSITION_MAX_MS` in transitionRun.js). The one-off moves finish by ~1.2 s so a fast load never cuts them: the rails are laid in 0.5 s and the train rolls in from 0.5 s, the bus parks by 1.2 s, the curtains are open by 1.2 s |
| **The train passes the whole way** (2026-11-29) | the train's minimum is **one complete pass** (it waits 0.35 s while the rails are laid, then each pass is 2 s: 0.2 s waiting off the left edge, then the crossing until it has fully left on the right). The page opens only **when a pass ends**, signalled by the animation itself (the browser's `animationiteration` event → `passEnded()` in transitionRun.js), never by guessing from a timer: the animation can start later than the click (the first visit loads its code), and a timer then opened the page with the train mid-screen. A safety timer opens it one pass + 0.5 s later if the signal never comes (a background tab). The numbers live once, in lib/categories.js (`pass`), and reach the CSS as variables. Once the page starts opening, the next train stays hidden |
| At most 10 s of animation | still no data → the animation stops; a normal "Still loading…" state with Cancel |
| Errors | shown after the minimum (never cutting the animation short), with **Try again** and **Back** |
| One at a time | [useCategoryTransition.js](../client/src/hooks/useCategoryTransition.js) ignores clicks while a transition runs (double clicks, other cards) |
| Into the next page | the scene dissolves (0.45 s), the page fades in; its data arrives with the navigation (`location.state`); a direct visit loads it itself |
| **Truly full screen** | the overlay and the Coming soon page are rendered straight into `<body>` (a React portal). Inside the page they were boxed in: the page's fade-in uses a transform, and a transformed element becomes the frame of its `position: fixed` children, so on a laptop the animation covered only the 1080px content column, under the navbar |
| Reduced motion | every scene has a static version under `prefers-reduced-motion: reduce`; the timing rules stay |

The four scenes are independent components, each with its own CSS file, in [components/transitions/](../client/src/components/transitions/): **Train** (rails laid, then a high-speed train, locomotive and two coaches, crossing at speed with overhead-line poles streaming past), **Bus** (the road rises, the bus drives in with dust and exhaust, lanes and skyline streaming past; when the page is ready it accelerates hard and leaves to the right, `exitMs` 950), **Movie** (the curtains start closed and open onto the glowing screen showing a seat-booking view, seats picked one by one), **Flight** (cloud banks rise, the plane climbs through them with contrails). CSS animations and inline SVG only: no new dependency.

*Tested: [transitionRun.test.js](../client/src/lib/transitionRun.test.js) with fake timers (instant data still waits the minimum; 4 s data opens at 4 s; with the real 1.3 s / 10 s: opens at 1.3 s not before, 7 s data plays the whole 7 s, no data by 10 s → "Still loading…" and still opens when it arrives; 12 s data → loading state at 10 s, then opens; an error only after the minimum, Try again; cancel; opens exactly once). [categories.test.js](../client/src/lib/categories.test.js): Train/Bus bookable, Movie/Flight not, a coming-soon category loads nothing. Checked in headless Chrome with screenshots: all four flows (Train/Bus → events → the event's booking page; Movie/Flight → Coming soon → Back to Home), double clicks, slow data, an error and retry, reduced motion (0 running animations), a phone-sized screen, and the frame rate of each scene (Train 137–145 fps, Bus 146, Flight 145, Movie 63). Measured in the page: Train/Movie/Flight opened at ~2.96 s with the old 2.5 s minimum; now ~1.85 s (1.3 s + the 0.45 s fade; the bus ~0.5 s more for its drive-off). **`npm run check:fullscreen`** ([e2e/fullscreen.mjs](../e2e/fullscreen.mjs)) opens Train at 375 / 768 / 1280 / 1920 px and Coming soon: the layer must cover the whole screen and be the top element at every corner and over the navbar, and the page must not open before 1.3 s.*

## Other details

- **Google result:** the callback redirects to `/?login=…`; `Layout` reads it **once** (when it's created after the full page load), shows a message, and removes it from the address bar.
- **Reset link:** the page reads `#token=` once and removes it from the address bar (and so from history).
- **React StrictMode** runs effects twice in development; data-loading effects use an `active` flag so a discarded run can't update state, and the API client's shared refresh prevents double refreshes.
- **Lint rules learned:** never call `setState` synchronously in an effect body; set state in async callbacks, or derive values during render.
- **Tests:** [api/client.test.js](../client/src/api/client.test.js) (fake `fetch`: refresh, single-flight, 409, session-over, errors), [lib/format.test.js](../client/src/lib/format.test.js), [lib/serverClock.test.js](../client/src/lib/serverClock.test.js).
