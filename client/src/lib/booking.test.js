// Helpers of the bus and train booking pages.
import { test, expect } from 'vitest'
import { duration, passengerErrors, seatRows, tomorrowInIndia, isPastTravelDate, nowForDateTimeInput, resultsLink, todayInIndia } from './booking.js'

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
