// "My bookings": bus, train and event bookings as ONE list of cards, sorted into three tabs.
//   upcoming   trips that haven't left (held or confirmed); event tickets paid or waiting for payment
//              (events have no performance date in the data, only a sale date: active tickets count here)
//   past       trips that have left
//   cancelled  cancelled, expired (not paid in time) or failed
// Upcoming: soonest first. Past and cancelled: the newest first.
import { formatMoney } from './format.js'

export const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
  { key: 'cancelled', label: 'Cancelled' },
]

const TRIP_STATUS = {
  held: { text: 'Waiting for payment', tone: 'warning' },
  confirmed: { text: 'Confirmed', tone: 'success' },
  cancelled: { text: 'Cancelled', tone: 'danger' },
  expired: { text: 'Expired', tone: 'danger' },
}
const ORDER_STATUS = {
  pending: { text: 'Waiting for payment', tone: 'warning' },
  paid: { text: 'Confirmed', tone: 'success' },
  failed: { text: 'Payment failed', tone: 'danger' },
  expired: { text: 'Expired', tone: 'danger' },
  cancelled: { text: 'Event cancelled', tone: 'danger' },
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const time = (iso) => new Date(iso).getTime()

function refundText(refund) {
  if (!refund) return null
  return refund.status === 'refunded' ? `Refunded ${formatMoney(refund.amountPaise)}` : `Refund of ${formatMoney(refund.amountPaise)} on its way`
}

function tripItem(kind, b, now) {
  const departed = time(b.trip.departsAt) <= now
  const active = b.status === 'held' || b.status === 'confirmed'
  const tab = !active ? 'cancelled' : departed ? 'past' : 'upcoming'
  const who =
    kind === 'bus'
      ? `Seats ${b.seats.map((s) => s.label).join(', ')}`
      : `${b.classCode} · ${plural(b.travellers.length, 'traveller')}${b.pnr ? ` · PNR ${b.pnr}` : ''}`
  const status = departed && b.status === 'confirmed' ? { text: 'Travelled', tone: 'info' } : (TRIP_STATUS[b.status] ?? { text: b.status, tone: 'info' })
  return {
    key: `${kind}-${b.id}`,
    kind,
    title: `${b.trip.from} → ${b.trip.to}`,
    subtitle: kind === 'train' && b.trip.trainName ? `${b.trip.trainNumber} · ${b.trip.trainName}` : kind === 'bus' && b.trip.operator ? b.trip.operator : null,
    when: b.trip.departsAt,
    sortAt: time(b.trip.departsAt),
    detail: who,
    amountPaise: b.amountPaise,
    status,
    refund: refundText(b.refund),
    to: `/book/${kind}/bookings/${b.id}`,
    action: b.status === 'held' && !departed ? { label: 'Continue booking', to: `/book/${kind}/bookings/${b.id}` } : { label: 'View ticket', to: `/book/${kind}/bookings/${b.id}` },
    tab,
  }
}

function orderItem(o) {
  const tab = o.status === 'paid' || o.status === 'pending' ? 'upcoming' : 'cancelled'
  return {
    key: `event-${o.id}`,
    kind: 'event',
    title: o.eventName,
    subtitle: o.pool === 'lottery' ? 'Won in the lucky draw' : null,
    when: o.createdAt,
    sortAt: time(o.createdAt),
    detail: o.status === 'paid' && o.ticketNumbers?.length ? `${plural(o.quantity, 'ticket')} · #${o.ticketNumbers.join(', #')}` : plural(o.quantity, 'ticket'),
    amountPaise: o.amountPaise,
    status: ORDER_STATUS[o.status] ?? { text: o.status, tone: 'info' },
    refund: refundText(o.refund),
    to: `/events/${o.eventId}`,
    action: o.status === 'pending' ? { label: 'Pay now', to: `/checkout/${o.id}` } : { label: 'View event', to: `/events/${o.eventId}` },
    tab,
  }
}

// { bus, train, orders } (any may be missing while loading) → { upcoming: [...], past: [...], cancelled: [...] }
export function groupBookings({ bus = [], train = [], orders = [] }, now = Date.now()) {
  const items = [...bus.map((b) => tripItem('bus', b, now)), ...train.map((b) => tripItem('train', b, now)), ...orders.map(orderItem)]
  const groups = { upcoming: [], past: [], cancelled: [] }
  for (const item of items) groups[item.tab].push(item)
  groups.upcoming.sort((a, b) => (a.kind === 'event') - (b.kind === 'event') || (a.kind === 'event' ? b.sortAt - a.sortAt : a.sortAt - b.sortAt))
  groups.past.sort((a, b) => b.sortAt - a.sortAt)
  groups.cancelled.sort((a, b) => b.sortAt - a.sortAt)
  return groups
}
