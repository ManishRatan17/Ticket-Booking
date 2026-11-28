// "Today" for travel is a calendar day in India, whatever the server's time zone. No database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPastTravelDate, todayInIndia } from '../src/lib/indiaDate.js';

test('today in India: just after midnight there it is already the next day (still yesterday in UTC)', () => {
  const justAfterMidnightIST = Date.parse('2026-11-28T18:45:00Z'); // 00:15 on 29 Nov in India
  assert.equal(todayInIndia(justAfterMidnightIST), '2026-11-29');
  const lateEveningIST = Date.parse('2026-11-29T18:20:00Z'); // 23:50 on 29 Nov in India
  assert.equal(todayInIndia(lateEveningIST), '2026-11-29');
});

test('a travel date before today (in India) is in the past; today and later are fine', () => {
  const now = Date.parse('2026-11-28T18:45:00Z'); // 29 Nov in India
  assert.equal(isPastTravelDate('2026-11-28', now), true);
  assert.equal(isPastTravelDate('2025-12-31', now), true);
  assert.equal(isPastTravelDate('2026-11-29', now), false, 'today: trips later today can still be booked');
  assert.equal(isPastTravelDate('2026-12-01', now), false);
});
