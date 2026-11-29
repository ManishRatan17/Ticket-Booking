// The four booking categories on the landing page, and the data each category page needs.
//   available: false = not built yet: its page is a "Coming soon" screen, no booking.
//   exitMs: how long its scene takes to leave once the page is ready (the bus drives off first).
//   pass: the train crosses the screen in passMs, starting at passStartMs: its animation lasts at least one
//   whole pass, and the page opens only when a pass has finished (the CSS reads the same numbers).
import { bookingApi } from '../api/bookings.js'

export const CATEGORIES = [
  { key: 'train', label: 'Train', plural: 'Trains', icon: 'train', emoji: '🚆', tagline: 'Intercity routes, sleeper berths and day trips', available: true, exitMs: 450, pass: { passStartMs: 350, passMs: 2000 } },
  { key: 'bus', label: 'Bus', plural: 'Buses', icon: 'bus', emoji: '🚌', tagline: 'City to city, door to door, day or night', available: true, exitMs: 950 },
  { key: 'movie', label: 'Movie', plural: 'Movies', icon: 'movie', emoji: '🎬', tagline: 'Premieres, blockbusters and the best seats', available: false, exitMs: 450 },
  { key: 'flight', label: 'Flight', plural: 'Flights', icon: 'plane', emoji: '✈️', tagline: 'Domestic and international, all fares', available: false, exitMs: 450 },
].map((c) => ({ ...c, path: `/book/${c.key}` }))

export const findCategory = (key) => CATEGORIES.find((c) => c.key === key) ?? null

// What a category page needs before it opens (loaded during the animation): for Train and Bus, the
// upcoming routes (the search form's suggestions). A category that isn't built yet needs no data.
export async function loadCategory(key) {
  const category = findCategory(key)
  if (!category) throw new Error(`Unknown category: ${key}`)
  if (!category.available) return null
  const { routes } = await bookingApi(key).routes()
  return { routes }
}
