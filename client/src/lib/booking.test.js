// Helpers of the bus and train booking pages.
import { test, expect } from 'vitest'
import { confirmationContacts, normalizePhone, duration, passengerErrors, seatRows, tomorrowInIndia, isPastTravelDate, nowForDateTimeInput, resultsLink, todayInIndia, seatDecks, seatName } from './booking.js'

test('seatRows: rows in order, the aisle in the middle (2 + 2), numbers sorted as numbers', () => {
  const labels = ['10A', '10B', '10C', '10D', '1A', '1B', '1C', '1D', '2A', '2B', '2C', '2D']
  const rows = seatRows(labels)
  expect(rows.map((r) => r.row)).toEqual([1, 2, 10])
  expect(rows[0]).toEqual({ row: 1, left: ['1A', '1B'], right: ['1C', '1D'] })
})

test('seatRows: an odd number of columns puts the extra one on the left (2 + 1)', () => {
  expect(seatRows(['1A', '1B', '1C'])).toEqual([{ row: 1, left: ['1A', '1B'], right: ['1C'] }])
})

test('passengerErrors: name, age and gender checked per passenger, like the server', () => {
  expect(passengerErrors([{ name: 'Ann', age: 30, gender: 'female' }])).toEqual({})
  expect(passengerErrors([{ name: ' A ', age: 0, gender: '' }, { name: 'Bob', age: '121', gender: 'male' }])).toEqual({
    '0.name': 'At least 2 characters',
    '0.age': 'An age from 1 to 120',
    '0.gender': 'Choose one',
    '1.age': 'An age from 1 to 120',
  })
})

test('duration and tomorrow (India)', () => {
  expect(duration('2026-12-01T10:00:00Z', '2026-12-01T13:25:00Z')).toBe('3h 25m')
  expect(duration('2026-12-01T10:00:00Z', '2026-12-01T10:40:00Z')).toBe('40m')
  // 20:00 UTC is already 01:30 the next day in India: "tomorrow" there is two UTC days later.
  expect(tomorrowInIndia(Date.parse('2026-11-30T20:00:00Z'))).toBe('2026-12-02')
})

test('today in India: just after midnight there, it is already the next day', () => {
  expect(todayInIndia(Date.parse('2026-11-28T18:45:00Z'))).toBe('2026-11-29') // 00:15 on 29 Nov in India
})

test('a travel date before today (India) is in the past; today and later are fine; no date is not "past"', () => {
  const now = Date.parse('2026-11-28T18:45:00Z') // 29 Nov in India
  expect(isPastTravelDate('2026-11-28', now)).toBe(true)
  expect(isPastTravelDate('2026-11-29', now)).toBe(false)
  expect(isPastTravelDate('2027-01-05', now)).toBe(false)
  expect(isPastTravelDate('', now)).toBe(false)
})

test('the earliest value for a date-and-time box: now, as YYYY-MM-DDTHH:mm', () => {
  expect(nowForDateTimeInput(new Date(2026, 10, 9, 7, 5))).toBe('2026-11-09T07:05')
})

test('back to results: the search for the trip’s own route and day (in India); a past day → the category', () => {
  const now = Date.parse('2026-11-29T06:00:00Z')
  const trip = { from: 'Pune', to: 'Goa', departsAt: '2026-12-01T19:30:00Z' } // 2 Dec, 01:00 in India
  expect(resultsLink('bus', trip, now)).toBe('/book/bus?from=Pune&to=Goa&date=2026-12-02')
  expect(resultsLink('train', { from: 'Navi Mumbai', to: 'Pune', departsAt: '2026-11-30T04:00:00Z' }, now)).toBe('/book/train?from=Navi+Mumbai&to=Pune&date=2026-11-30')
  expect(resultsLink('bus', { from: 'Pune', to: 'Goa', departsAt: '2026-11-20T04:00:00Z' }, now)).toBe('/book/bus')
  expect(resultsLink('train', undefined, now)).toBe('/book/train')
})

test('a two-deck bus: one map per deck, lower first, each laid out like a one-deck bus', () => {
  const decks = seatDecks(['U1A', 'U1B', 'U1C', 'L1A', 'L1B', 'L1C', 'L2A', 'L2B', 'L2C'])
  expect(decks.map((d) => [d.deck, d.title, d.rows.length])).toEqual([
    ['L', 'Lower deck', 2],
    ['U', 'Upper deck', 1],
  ])
  expect(decks[0].rows[0]).toEqual({ row: 1, left: ['L1A', 'L1B'], right: ['L1C'] })
})

test('one deck: a single map with no title (as before)', () => {
  const decks = seatDecks(['1A', '1B', '2A', '2B'])
  expect(decks).toHaveLength(1)
  expect(decks[0]).toMatchObject({ deck: '', title: null })
  expect(decks[0].rows.map((r) => r.row)).toEqual([1, 2])
})

test('seat names for people: the deck spelled out', () => {
  expect([seatName('U2A'), seatName('L1C'), seatName('7C')]).toEqual(['Upper 2A', 'Lower 1C', '7C'])
})

test('booking requires an Indian mobile number', () => {
  for (const value of ['9876543210', '+91 98765-43210']) expect(normalizePhone(value)).toBe('+919876543210')
  for (const value of [undefined, '', '1234567890', '+1 9876543210', '98765432100']) expect(normalizePhone(value)).toBeNull()
})

test('confirmation shows masked contacts for enabled channels only', () => {
  const booking = { contactEmail: 'ann@example.com', contactPhone: '+919876543210' }
  expect(confirmationContacts(booking)).toBe('')
  booking.confirmationChannels = ['sms', 'email']
  expect(confirmationContacts(booking)).toBe('a***@example.com · +91 ******3210')
})
