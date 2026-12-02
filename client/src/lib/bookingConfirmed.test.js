import { test, expect } from 'vitest'
import { cityCode, toConfirmedProps } from './bookingConfirmed.js'

test('cityCode uses known station/city codes and falls back to 3 letters', () => {
  expect(cityCode('Bengaluru')).toBe('BLR')
  expect(cityCode('Mumbai')).toBe('BOM')
  expect(cityCode('Hubballi')).toBe('UBL')
  expect(cityCode('Vadodara')).toBe('VAD')
  expect(cityCode('')).toBe('---')
})

test('toConfirmedProps formats a train booking dynamically', () => {
  const props = toConfirmedProps('train', {
    id: 42,
    pnr: 'PNR-849201',
    classCode: '3A',
    amountPaise: 85000,
    trip: {
      from: 'Bengaluru',
      to: 'Hubballi',
      departsAt: '2026-12-03T17:00:00Z', // 22:30 in India
    },
    travellers: [
      { berth: 'B2 · 24', passenger: { name: 'Manish Ratan', age: 24 } },
      { berth: 'B2 · 25', passenger: { name: 'Asha Ratan', age: 22 } },
    ],
  })

  expect(props).toEqual({
    mode: 'train',
    fromCode: 'BLR',
    fromCity: 'Bengaluru',
    toCode: 'UBL',
    toCity: 'Hubballi',
    pnr: 'PNR-849201',
    date: 'Thu 3 Dec',
    time: '22:30',
    seat: '3A · B2 · 24, B2 · 25',
    passenger: 'Manish Ratan +1 more',
    amount: '₹850.00',
  })
})

test('toConfirmedProps formats a free bus booking without PNR', () => {
  const props = toConfirmedProps('bus', {
    id: 19,
    pnr: null,
    amountPaise: 0,
    trip: {
      from: 'Pune',
      to: 'Nashik',
      departsAt: '2026-12-04T03:30:00Z', // 09:00 in India
    },
    seats: [{ label: '1A', passenger: { name: 'Priya Nair', age: 29 } }],
  })

  expect(props).toEqual({
    mode: 'bus',
    fromCode: 'PUNE',
    fromCity: 'Pune',
    toCode: 'NAS',
    toCity: 'Nashik',
    pnr: 'Booking #19',
    date: 'Fri 4 Dec',
    time: '09:00',
    seat: '1A',
    passenger: 'Priya Nair',
    amount: 'Free',
  })
})
