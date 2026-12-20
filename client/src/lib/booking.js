export function confirmationContacts(booking) {
  const email = booking.contactEmail
  const channels = booking.confirmationChannels ?? []
  const phone = normalizePhone(booking.contactPhone)
  const contacts = []
  if (channels.includes('email') && email) contacts.push(email.replace(/^(.).*@/, '$1***@'))
  if (channels.includes('sms') && phone) contacts.push('+91 ******' + phone.slice(-4))
  return contacts.join(' · ')
}

// Pure helpers for the bus and train booking pages (tested in booking.test.js).

// Bus seat labels ("1A", "1B", … "10D") → rows for the seat map, with the aisle in the middle:
//   [{ row: 1, left: ['1A', '1B'], right: ['1C', '1D'] }, …]
// A two-deck bus (labels L… and U…): one seat map per deck, lower first. One deck: a single map, no title.
const DECKS = { L: 'Lower deck', U: 'Upper deck' }
export function seatDecks(labels) {
  const byDeck = new Map()
  for (const label of labels) {
    const deck = /^[LU]/.test(label) ? label[0] : ''
    if (!byDeck.has(deck)) byDeck.set(deck, [])
    byDeck.get(deck).push(label)
  }
  return [...byDeck.entries()]
    .sort(([a], [b]) => (a === 'U') - (b === 'U'))
    .map(([deck, deckLabels]) => ({ deck, title: DECKS[deck] ?? null, rows: seatRows(deckLabels) }))
}

// A seat's name for people: "U2A" → "Upper 2A", "L1C" → "Lower 1C", "7C" → "7C".
export const seatName = (label) => (/^L/.test(label) ? `Lower ${label.slice(1)}` : /^U/.test(label) ? `Upper ${label.slice(1)}` : label)

export function seatRows(labels) {
  const rows = new Map()
  const columns = new Set()
  for (const label of labels) {
    const m = /^[LU]?(\d+)([A-Z])$/.exec(label) // a two-deck bus: L… / U…
    if (!m) continue
    const row = Number(m[1])
    columns.add(m[2])
    if (!rows.has(row)) rows.set(row, [])
    rows.get(row).push(label)
  }
  const sortedColumns = [...columns].sort()
  const leftCount = Math.ceil(sortedColumns.length / 2)
  const leftColumns = new Set(sortedColumns.slice(0, leftCount))
  return [...rows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([row, seats]) => {
      const sorted = [...seats].sort()
      return {
        row,
        left: sorted.filter((s) => leftColumns.has(s.slice(-1))),
        right: sorted.filter((s) => !leftColumns.has(s.slice(-1))),
      }
    })
}

// The passenger form's checks, matching the server's (it checks again). Returns { "0.name": "…", … }.
export function passengerErrors(passengers) {
  const errors = {}
  passengers.forEach((p, i) => {
    const name = (p.name ?? '').trim()
    if (name.length < 2) errors[`${i}.name`] = 'At least 2 characters'
    else if (name.length > 60) errors[`${i}.name`] = 'At most 60 characters'
    const age = Number(p.age)
    if (!Number.isInteger(age) || age < 1 || age > 120) errors[`${i}.age`] = 'An age from 1 to 120'
    if (!['female', 'male', 'other'].includes(p.gender)) errors[`${i}.gender`] = 'Choose one'
  })
  return errors
}

export function normalizePhone(input) {
  const digits = input?.trim().replace(/[ -]/g, '').replace(/^\+91/, '')
  return /^[6-9]\d{9}$/.test(digits) ? '+91' + digits : null
}

// "3h 25m" between two times.
export function duration(from, to) {
  const minutes = Math.max(0, Math.round((new Date(to) - new Date(from)) / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

// Tomorrow as YYYY-MM-DD in India (the server's "travel date").
export const tomorrowInIndia = (now = Date.now()) => new Date(now + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// Today as YYYY-MM-DD in India: the earliest travel date (the server refuses earlier ones too).
export const todayInIndia = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// A travel date before today in India: no journeys in the past.
export const isPastTravelDate = (date, now = Date.now()) => Boolean(date) && date < todayInIndia(now)
export const PAST_DATE_MESSAGE = "That date has passed. Choose today or a later date."

// "Now" for a <input type="datetime-local"> (its value is in the browser's own time zone): YYYY-MM-DDTHH:mm.
export function nowForDateTimeInput(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

// The words for a booking's state.
export const BOOKING_STATUS_TEXT = {
  held: 'held, waiting for details and payment',
  confirmed: 'confirmed',
  cancelled: 'cancelled',
  expired: 'expired (not paid in time)',
}

export const CLASS_NAMES = {
  '1A': 'First AC',
  '2A': 'AC 2-tier',
  '3A': 'AC 3-tier',
  SL: 'Sleeper',
  CC: 'AC Chair Car',
  '2S': 'Second Sitting',
}

// "14:05" in India.
export const timeInIndia = (when) => new Date(when).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })

// Where a back link goes: the search results for this trip's route and day (the search lives in the URL,
// so this works from a shared link or after a refresh too). A day that has passed → the category page.
export function resultsLink(kind, trip, now = Date.now()) {
  const when = new Date(trip?.departsAt).getTime()
  if (!trip?.from || !trip?.to || Number.isNaN(when)) return `/book/${kind}`
  const date = todayInIndia(when)
  if (isPastTravelDate(date, now)) return `/book/${kind}`
  return `/book/${kind}?${new URLSearchParams({ from: trip.from, to: trip.to, date })}`
}
