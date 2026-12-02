// The Trains and Buses pages before any search: the upcoming trips (GET /api/{bus|train}/trips with no
// filters: the next 30 days, at most 50, soonest first) grouped by travel day IN INDIA, the day the
// tickets are sold for. Pure, so it is tested without a browser.
import { todayInIndia, tomorrowInIndia } from './booking.js'

export const UPCOMING_DAYS = 30 // the server's window (server/src/lib/tripListing.js)

const dayOf = (when) => new Date(when).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) // YYYY-MM-DD

// "Today", "Tomorrow", or "Wed, 3 Dec"
export function dayLabel(day, now = Date.now()) {
  if (day === todayInIndia(now)) return 'Today'
  if (day === tomorrowInIndia(now)) return 'Tomorrow'
  // noon in India: the same calendar day whatever the device's own time zone
  return new Date(`${day}T12:00:00+05:30`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
}

// trips (soonest first) → [{ day, label, trips }], the days in order, each day's trips in their order
export function groupByDay(trips, now = Date.now()) {
  const groups = []
  for (const trip of trips) {
    const day = dayOf(trip.departsAt)
    let group = groups.at(-1)
    if (!group || group.day !== day) {
      group = { day, label: dayLabel(day, now), trips: [] }
      groups.push(group)
    }
    group.trips.push(trip)
  }
  return groups
}
