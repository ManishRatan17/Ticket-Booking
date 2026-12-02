// The upcoming trips, grouped by their travel day in India.
import { test, expect } from 'vitest'
import { dayLabel, groupByDay } from './upcomingTrips.js'

// "now" = 1 Dec 2026, 10:00 in India (04:30 UTC)
const NOW = Date.parse('2026-12-01T04:30:00Z')
const trip = (id, departsAt) => ({ id, departsAt })

test('Today, Tomorrow, then the weekday and date', () => {
  expect(dayLabel('2026-12-01', NOW)).toBe('Today')
  expect(dayLabel('2026-12-02', NOW)).toBe('Tomorrow')
  expect(dayLabel('2026-12-03', NOW)).toBe('Thu 3 Dec')
  expect(dayLabel('2027-01-05', NOW)).toBe('Tue 5 Jan')
})

test('trips land on their day in India, in order', () => {
  const groups = groupByDay(
    [
      trip(1, '2026-12-01T12:00:00Z'), // 17:30 today
      trip(2, '2026-12-01T18:00:00Z'), // 23:30 today in India (already the 2nd in some places: still today)
      trip(3, '2026-12-01T18:45:00Z'), // 00:15 on the 2nd in India (still the 1st in UTC: tomorrow here)
      trip(4, '2026-12-02T03:00:00Z'),
      trip(5, '2026-12-03T05:00:00Z'),
    ],
    NOW,
  )
  expect(groups.map((g) => [g.label, g.trips.map((t) => t.id)])).toEqual([
    ['Today', [1, 2]],
    ['Tomorrow', [3, 4]],
    ['Thu 3 Dec', [5]],
  ])
  expect(groups[2].day).toBe('2026-12-03')
})

test('nothing coming up: no groups', () => {
  expect(groupByDay([], NOW)).toEqual([])
})
