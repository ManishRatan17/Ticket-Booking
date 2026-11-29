// Admin → Bus trips / Trains: the words for a trip, its status, and its numbers.

export const TRIP_TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'departed', label: 'Departed' },
  { key: 'cancelled', label: 'Cancelled' },
]

export const TRIP_STATUS = {
  upcoming: { text: 'Upcoming', tone: 'success' },
  departed: { text: 'Departed', tone: 'info' },
  cancelled: { text: 'Cancelled', tone: 'danger' },
}

// "Neeta Volvo · MH14 XY 9876 · sleeper, two decks" or "12123 · Deccan Queen"
export function tripTitle(t) {
  if (t.kind === 'train') return `${t.trainNumber} · ${t.trainName}`
  const layout = [t.berthType === 'sleeper' ? 'sleeper' : null, t.decks === 2 ? 'two decks' : null].filter(Boolean).join(', ')
  return [t.operator, t.busNumber, layout || null].filter(Boolean).join(' · ')
}

// The cancel button's warning: what will happen, in numbers.
export function cancelWarning(trip, bookings) {
  const active = bookings.filter((b) => b.status === 'held' || b.status === 'confirmed')
  const paid = active.filter((b) => b.status === 'confirmed' && b.paid)
  const money = paid.reduce((sum, b) => sum + b.amountPaise, 0)
  return { active: active.length, paid: paid.length, refundPaise: money }
}
