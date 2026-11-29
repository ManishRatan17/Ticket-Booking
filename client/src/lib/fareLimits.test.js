// The admin forms show the same fare limits the server enforces.
import { test, expect } from 'vitest'
import { FARE_LIMITS_PAISE, fareHint, maxFareRupees } from './fareLimits.js'
import { FARE_LIMITS_PAISE as SERVER_LIMITS } from '../../../server/src/lib/fareLimits.js'

test('the copy equals the server list (change one, the other must follow)', () => {
  expect(FARE_LIMITS_PAISE).toEqual(SERVER_LIMITS)
})

test('the limits as the forms say them: events ₹1,00,000, flights ₹50,000, the rest ₹10,000', () => {
  expect(fareHint('event')).toBe('Up to ₹1,00,000')
  expect(fareHint('flight')).toBe('Up to ₹50,000')
  for (const kind of ['movie', 'train', 'bus']) expect(fareHint(kind)).toBe('Up to ₹10,000')
  expect(maxFareRupees('bus')).toBe(10_000)
})
