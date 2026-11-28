// The home page shows real numbers only: these are the rules that turn data into its words.
import { test, expect } from 'vitest'
import { eventArt, EVENT_ART_COUNT, liveSalesText, soldPercent, upcomingTrips } from './home.js'

test('the live pill counts sales that are on, not cancelled and not sold out', () => {
  const events = [
    { onSale: true, available: 5 },
    { onSale: true, available: 1 },
    { onSale: true, available: 0 }, // sold out
    { onSale: true, available: 9, cancelledAt: '2026-11-01T00:00:00Z' },
    { onSale: false, available: 50 }, // opens later
  ]
  expect(liveSalesText(events)).toBe('2 sales live now')
  expect(liveSalesText([{ onSale: true, available: 3 }])).toBe('1 sale live now')
})

test('nothing on sale (or no data yet) → a plain promise, never a made-up number', () => {
  expect(liveSalesText([])).toBe('Fair queues, no bots')
  expect(liveSalesText(null)).toBe('Fair queues, no bots')
  expect(liveSalesText([{ onSale: false, available: 10 }])).toBe('Fair queues, no bots')
})

test('upcoming trips add up the routes; unknown until the routes have loaded', () => {
  expect(upcomingTrips([{ trips: 3 }, { trips: 2 }, { trips: '4' }])).toBe(9)
  expect(upcomingTrips([])).toBe(0)
  expect(upcomingTrips(undefined)).toBeNull()
})

test('sold percent: the share already sold, kept between 0 and 100', () => {
  expect(soldPercent({ totalTickets: 120, available: 18 })).toBe(85)
  expect(soldPercent({ totalTickets: 80, available: 80 })).toBe(0)
  expect(soldPercent({ totalTickets: 50, available: 0 })).toBe(100)
  expect(soldPercent({ totalTickets: 0, available: 0 })).toBe(0)
})

test('the same event always gets the same picture, one of four', () => {
  expect(eventArt(7)).toBe(eventArt('7'))
  for (const id of [1, 2, 3, 4, 5, 99, 1000]) {
    expect(eventArt(id)).toBeGreaterThanOrEqual(1)
    expect(eventArt(id)).toBeLessThanOrEqual(EVENT_ART_COUNT)
  }
})
