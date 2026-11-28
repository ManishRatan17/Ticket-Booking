// The home page's numbers, from real data only (never invented): how many sales are live, how many
// trips are coming up in a category, how full an event is, and which picture an event card gets.

// The live pill in the hero: "2 sales live now", or a plain promise when nothing is on sale.
export function liveSalesText(events) {
  if (!Array.isArray(events)) return 'Fair queues, no bots'
  const live = events.filter((e) => e.onSale && !e.cancelledAt && e.available > 0).length
  if (live === 0) return 'Fair queues, no bots'
  return `${live} ${live === 1 ? 'sale' : 'sales'} live now`
}

// Upcoming trips in a category, from GET /api/{bus|train}/routes ([{ from, to, trips, nextDeparture }]).
export function upcomingTrips(routes) {
  if (!Array.isArray(routes)) return null
  return routes.reduce((sum, r) => sum + (Number(r.trips) || 0), 0)
}

// How full an event is: the share of tickets already sold (0–100).
export function soldPercent(event) {
  if (!event?.totalTickets) return 0
  const sold = event.totalTickets - (event.available ?? event.totalTickets)
  return Math.min(100, Math.max(0, Math.round((sold / event.totalTickets) * 100)))
}

// Each event card gets one of four header pictures, always the same one for the same event.
export const EVENT_ART_COUNT = 4
export function eventArt(id) {
  const n = Math.abs(Number.parseInt(id, 10)) || 0
  return (n % EVENT_ART_COUNT) + 1
}
