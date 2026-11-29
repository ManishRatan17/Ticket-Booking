// The search box's suggestions (components/booking/CitySearch.jsx): what to offer under From / To for the
// text typed so far. Pure, so the rules are tested without a browser. The data is GET /api/{train|bus}/routes:
// [{ from, to, trips, nextDeparture, trains: [{ number, name, nextDeparture }] }] (buses: operators: [{ name, … }]).
//
// Two kinds of suggestion, both filling From AND To when chosen:
//   route    "Pune → Mumbai · 3 trips", with the trains on it underneath ("12124 Deccan Queen, 11008 …")
//   service  a train found by its number or name ("12123 Deccan Queen", "Mumbai → Pune · next 3 Dec"),
//            or a bus operator by its name

export const MAX_SUGGESTIONS = 8
const SERVICES_WITH_ROUTES = 3 // when both kinds match, keep room for a few trains
const norm = (s) => (s ?? '').trim().toLowerCase()

// "pun" matches "Pune"; "mum" matches "Navi Mumbai" (the start of any word); "navi m" too.
export function cityMatches(city, text) {
  const c = norm(city)
  const q = norm(text)
  if (!q) return true
  return c.startsWith(q) || c.split(/[\s-]+/).some((w) => w.startsWith(q))
}

// a train by the start of its number ("121" → 12123) or any part of its name ("queen"); an operator by its name
function serviceMatches(service, q) {
  return Boolean(service.number?.startsWith(q)) || norm(service.name).includes(q)
}

const servicesOf = (route) => route.trains ?? route.operators ?? []
export const serviceLabel = (s) => (s.number ? `${s.number} ${s.name}` : s.name)
const dayInIndia = (when) => new Date(when).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })

// "12124 Deccan Queen, 11008 Deccan Express +2 more"
export function servicesLine(route, shown = 2) {
  const all = servicesOf(route)
  const names = all.slice(0, shown).map(serviceLabel).join(', ')
  return all.length > shown ? `${names} +${all.length - shown} more` : names
}

const routeOption = (r) => ({
  key: `route|${r.from}|${r.to}`,
  type: 'route',
  icon: 'pin',
  from: r.from,
  to: r.to,
  label: `${r.from} → ${r.to}`,
  meta: `${r.trips} ${r.trips === 1 ? 'trip' : 'trips'}`,
  detail: servicesLine(r),
})
const serviceOption = (r, s) => ({
  key: `service|${s.number ?? ''}|${s.name}|${r.from}|${r.to}`,
  type: 'service',
  icon: s.number ? 'train' : 'bus',
  from: r.from,
  to: r.to,
  label: serviceLabel(s),
  meta: null,
  detail: `${r.from} → ${r.to} · next ${dayInIndia(s.nextDeparture)}`,
  next: s.nextDeparture,
})

// field 'from': routes leaving from a matching city. field 'to': routes arriving in a matching city, only
// those from the chosen From city when it is one we know. Trains/operators once 2+ letters are typed.
export function suggestCities(routes, { field, text = '', from = '' }) {
  let pool = routes
  if (field === 'to' && norm(from)) {
    const fromHere = routes.filter((r) => norm(r.from) === norm(from))
    if (fromHere.length) pool = fromHere
  }
  const routeOptions = pool.filter((r) => cityMatches(field === 'to' ? r.to : r.from, text)).map(routeOption)
  const q = norm(text)
  const serviceOptions =
    q.length < 2
      ? []
      : pool
          .flatMap((r) => servicesOf(r).filter((s) => serviceMatches(s, q)).map((s) => serviceOption(r, s)))
          .sort((a, b) => new Date(a.next) - new Date(b.next))
  const keptRoutes = routeOptions.slice(0, MAX_SUGGESTIONS - Math.min(serviceOptions.length, SERVICES_WITH_ROUTES))
  return [...keptRoutes, ...serviceOptions.slice(0, MAX_SUGGESTIONS - keptRoutes.length)]
}
