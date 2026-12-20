import { test, expect } from 'vitest'
import { cityCode, didTransitionToPaid, toConfirmedProps, toEventConfirmedProps } from './bookingConfirmed.js'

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

test('toEventConfirmedProps formats a main-pool paid order with India date and trimmed email', () => {
  const props = toEventConfirmedProps(
    {
      id: 51,
      eventId: 7,
      eventName: 'Acoustic Night Live',
      quantity: 2,
      amountPaise: 99800,
      status: 'paid',
      pool: 'main',
      paidAt: '2026-12-03T19:00:00Z', // 00:30 Fri 4 Dec in Asia/Kolkata (Thu 3 Dec in UTC)
      createdAt: '2026-12-03T18:50:00Z',
      ticketNumbers: [12, 13],
    },
    '  ann@example.com  ',
  )

  expect(props).toEqual({
    mode: 'event',
    pill: 'Event Ticket',
    pnr: 'Order #51',
    eventName: 'Acoustic Night Live',
    ticketNumbers: '#12, #13',
    date: 'Fri 4 Dec',
    seat: '2',
    passenger: 'ann@example.com',
    amount: '₹998.00',
  })
})

test('toEventConfirmedProps formats a lucky draw order and falls back to createdAt when paidAt is null', () => {
  const props = toEventConfirmedProps(
    {
      id: 88,
      eventId: 9,
      eventName: 'Indie Fest',
      quantity: 1,
      amountPaise: 49900,
      status: 'paid',
      pool: 'lottery',
      paidAt: null,
      createdAt: '2026-12-05T18:45:00Z', // 00:15 Sun 6 Dec in Asia/Kolkata
      ticketNumbers: [4],
    },
    'bob@example.com',
  )

  expect(props).toEqual({
    mode: 'event',
    pill: 'Lucky Draw',
    pnr: 'Order #88',
    eventName: 'Indie Fest',
    ticketNumbers: '#4',
    date: 'Sun 6 Dec',
    seat: '1',
    passenger: 'bob@example.com',
    amount: '₹499.00',
  })
})

test('toEventConfirmedProps handles zero-amount events, missing ticket numbers, and blank emails', () => {
  const withEmptyTickets = toEventConfirmedProps(
    {
      id: 102,
      eventName: 'Community Meetup',
      quantity: 3,
      amountPaise: 0,
      pool: 'main',
      paidAt: '2026-12-04T10:00:00Z',
      ticketNumbers: [],
    },
    '   ',
  )

  expect(withEmptyTickets).toEqual({
    mode: 'event',
    pill: 'Event Ticket',
    pnr: 'Order #102',
    eventName: 'Community Meetup',
    ticketNumbers: 'Issued',
    date: 'Fri 4 Dec',
    seat: '3',
    passenger: 'Confirmed buyer',
    amount: '₹0.00',
  })

  const withMissingTickets = toEventConfirmedProps(
    {
      id: 103,
      eventName: 'Open Mic',
      quantity: 1,
      amountPaise: 0,
      paidAt: '2026-12-04T10:00:00Z',
    },
    undefined,
  )

  expect(withMissingTickets.ticketNumbers).toBe('Issued')
  expect(withMissingTickets.passenger).toBe('Confirmed buyer')
  expect(withMissingTickets.pill).toBe('Event Ticket')
})

test('didTransitionToPaid returns true only on pending -> paid transitions', () => {
  expect(didTransitionToPaid('pending', { status: 'paid' })).toBe(true)
  expect(didTransitionToPaid('paid', { status: 'paid' })).toBe(false)
  expect(didTransitionToPaid('pending', { status: 'failed' })).toBe(false)
  expect(didTransitionToPaid('pending', { status: 'expired' })).toBe(false)
  expect(didTransitionToPaid(null, { status: 'paid' })).toBe(false)
  expect(didTransitionToPaid(undefined, { status: 'paid' })).toBe(false)
  expect(didTransitionToPaid('pending', null)).toBe(false)
})
