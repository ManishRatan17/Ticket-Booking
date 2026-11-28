# Design: "Premium travel" (approved 2026-11-28)

The look the user chose for the whole site, after the eight try-out themes and the Sketchbook doodle
theme were judged too basic. This folder is the **reference**; the real implementation goes into
`client/src/styles/` (tokens) and the existing pages and components.

| File | What |
|---|---|
| [premium-travel-preview.html](premium-travel-preview.html) | the approved one-page preview (open it in a browser; sample content, nothing clickable) |
| [premium-travel-1280.jpg](premium-travel-1280.jpg), [premium-travel-375.jpg](premium-travel-375.jpg) | the same page on a laptop and on a phone |

## The design decisions

| Part | Choice |
|---|---|
| Colours | deep **navy** (950 `#070f24` → 600 `#24448a`, tints 100 `#e6ecf8` / 50 `#f2f5fc`) + **one warm accent, amber** (`#f5a524` / `#e08e0b`, tint `#fff1d6`); page `#f6f7fb`, white surfaces, text `#0e1730`, muted `#5b6478`, borders `#e5e8f0` |
| Category hues | train blue `#2563eb`, bus amber `#d97706`, movie pink `#db2777`, flight cyan `#0891b2`, each with a pale tint |
| Font | **Plus Jakarta Sans** 400–800 (OFL; self-host it in the app, like Caveat, so the CSP needs no change); tight letter-spacing on headings (-0.02 to -0.035em) |
| Shape and depth | radii 10 / 14 / 20 / 28 px; soft layered shadows (`0 10px 30px -12px` navy), a deep one for the floating search panel |
| Navbar | white, translucent with blur, sticky; logo = navy rounded square with an amber ticket icon + "Travel & events"; pill links; an account chip with an amber avatar |
| Hero | navy gradient with amber and blue glows, dotted route lines with a plane flying along one; a "people booking right now" pill with a pulsing dot; a big headline + a **word ticker** (Trains → Buses → Movies → Flights, amber); 3 stats; on laptops a floating **e-ticket** (route, seats, barcode, PNR) and a "seats confirmed" note |
| Search panel | white, floating over the bottom of the hero: category tabs (Movies / Flights marked "Soon"), From ⇅ To, Date, Travellers, an amber **Search** button; stacked on phones, one row on laptops |
| Category boxes | 2×2 on phones, 4 across from 1024 px: icon in a tinted square, title, one line, an availability chip ("48 trips this week" / "Coming soon"), "Explore →"; a tinted circle in the corner grows on hover; lift on hover |
| Event cards | gradient art header with a date tag and a status pill, name, place, a "% sold" bar, price + button |
| Trust row | fair queue · secure payments · instant e-tickets |
| Footer | navy, four columns |
| Motion | entrance fade-up, the ticker, the floating ticket, the flying plane: all off under `prefers-reduced-motion` |
| Icons | inline SVG line icons (24px grid, 1.8 stroke), one `<symbol>` sprite |
