// My bookings: one list, three tabs, the right order.
import { test, expect } from 'vitest'
import { groupBookings } from './myBookings.js'

const NOW = Date.parse('2026-11-29T06:00:00Z')
const at = (h) => new Date(NOW + h * 3_600_000).toISOString()
const bus = (id, status, departsInH, extra = {}) => ({ id, status, amountPaise: 1000, seats: [{ label: '2A' }, { label: '2B' }], trip: { from: 'Pune', to: 'Goa', departsAt: at(departsInH), operator: 'Neeta' }, ...extra })
const train = (id, status, departsInH, extra = {}) => ({ id, status, amountPaise: 2000, classCode: 'SL', pnr: '4821907316', travellers: [{}, {}], trip: { from: 'Mumbai', to: 'Pune', departsAt: at(departsInH), trainNumber: '12123', trainName: 'Deccan Queen' }, ...extra })
const order = (id, status, createdH, extra = {}) => ({ id, eventId: 7, eventName: 'Indie Night', quantity: 2, amountPaise: 99800, status, ticketNumbers: status === 'paid' ? [11, 12] : [], createdAt: at(createdH), ...extra })
const keys = (list) => list.map((i) => i.key)

test('each booking lands in the right tab', () => {
  const g = groupBookings(
    {
      bus: [bus(1, 'confirmed', 48), bus(2, 'held', 24), bus(3, 'confirmed', -24), bus(4, 'cancelled', 48), bus(5, 'expired', 2)],
      train: [train(1, 'confirmed', 72), train(2, 'confirmed', -48)],
      orders: [order(1, 'paid', -10), order(2, 'pending', -1), order(3, 'expired', -5), order(4, 'cancelled', -30), order(5, 'failed', -2)],
    },
    NOW,
  )
  expect(keys(g.upcoming).sort()).toEqual(['bus-1', 'bus-2', 'event-1', 'event-2', 'train-1'].sort())
  expect(keys(g.past).sort()).toEqual(['bus-3', 'train-2'].sort())
  expect(keys(g.cancelled).sort()).toEqual(['bus-4', 'bus-5', 'event-3', 'event-4', 'event-5'].sort())
})

test('upcoming trips: soonest first, then event tickets (newest first); past and cancelled: newest first', () => {
  const g = groupBookings(
    {
      bus: [bus(1, 'confirmed', 72), bus(2, 'confirmed', 5), bus(3, 'confirmed', -5), bus(4, 'confirmed', -50)],
      train: [train(1, 'confirmed', 30)],
      orders: [order(1, 'paid', -40), order(2, 'paid', -2), order(3, 'expired', -1), order(4, 'failed', -9)],
    },
    NOW,
  )
  expect(keys(g.upcoming)).toEqual(['bus-2', 'train-1', 'bus-1', 'event-2', 'event-1'])
  expect(keys(g.past)).toEqual(['bus-3', 'bus-4'])
  expect(keys(g.cancelled)).toEqual(['event-3', 'event-4'])
})

test('a card says what it is: the route, the train, seats or PNR, tickets, the status and the next step', () => {
  const g = groupBookings({ bus: [bus(1, 'held', 24)], train: [train(1, 'confirmed', -3)], orders: [order(1, 'paid', -1), order(2, 'pending', -1)] }, NOW)
  const [held] = g.upcoming.filter((i) => i.kind === 'bus')
  expect(held).toMatchObject({ title: 'Pune → Goa', subtitle: 'Neeta', detail: 'Seats 2A, 2B', status: { text: 'Waiting for payment' }, action: { label: 'Continue booking', to: '/book/bus/bookings/1' } })
  expect(g.past[0]).toMatchObject({ title: 'Mumbai → Pune', subtitle: '12123 · Deccan Queen', detail: 'SL · 2 travellers · PNR 4821907316', status: { text: 'Travelled' } })
  const paid = g.upcoming.find((i) => i.key === 'event-1')
  expect(paid).toMatchObject({ detail: '2 tickets · #11, #12', status: { text: 'Confirmed' }, to: '/events/7' })
  expect(g.upcoming.find((i) => i.key === 'event-2').action).toEqual({ label: 'Pay now', to: '/checkout/2' })
})

test('refunds are spelled out; nothing loaded yet → empty tabs', () => {
  const g = groupBookings({ bus: [bus(1, 'cancelled', 24, { refund: { status: 'pending', amountPaise: 1000 } })], orders: [order(1, 'cancelled', -3, { refund: { status: 'refunded', amountPaise: 99800 } })] }, NOW)
  expect(g.cancelled.find((i) => i.kind === 'bus').refund).toMatch(/^Refund of .* on its way$/)
  expect(g.cancelled.find((i) => i.kind === 'event').refund).toMatch(/^Refunded /)
  expect(groupBookings({}, NOW)).toEqual({ upcoming: [], past: [], cancelled: [] })
})
