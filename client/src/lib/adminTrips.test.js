// Admin → Bus trips / Trains: a trip's title, and what cancelling it will do.
import { test, expect } from 'vitest'
import { cancelWarning, tripTitle } from './adminTrips.js'

test('a trip\'s title: the bus (and its layout) or the train', () => {
  expect(tripTitle({ kind: 'bus', operator: 'Neeta Volvo', busNumber: 'MH14 XY 9876', berthType: 'seater', decks: 1 })).toBe('Neeta Volvo · MH14 XY 9876')
  expect(tripTitle({ kind: 'bus', operator: 'VRL', busNumber: 'KA01', berthType: 'sleeper', decks: 2 })).toBe('VRL · KA01 · sleeper, two decks')
  expect(tripTitle({ kind: 'train', trainNumber: '12123', trainName: 'Deccan Queen' })).toBe('12123 · Deccan Queen')
})

test('before cancelling: how many bookings will be cancelled, how many paid ones refunded, and how much money', () => {
  const bookings = [
    { status: 'confirmed', paid: true, amountPaise: 130_000 },
    { status: 'confirmed', paid: true, amountPaise: 89_000 },
    { status: 'held', paid: false, amountPaise: 65_000 },
    { status: 'cancelled', paid: true, amountPaise: 50_000 }, // already cancelled (refunded before)
    { status: 'expired', paid: false, amountPaise: 65_000 },
  ]
  expect(cancelWarning({}, bookings)).toEqual({ active: 3, paid: 2, refundPaise: 219_000 })
  expect(cancelWarning({}, [])).toEqual({ active: 0, paid: 0, refundPaise: 0 })
})
