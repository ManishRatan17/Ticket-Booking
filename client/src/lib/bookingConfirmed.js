// Maps a confirmed bus or train booking from the API into the props expected by
// BookingConfirmedModal (the "Ticket Slide into Wallet" animation). Pure, so tested directly.
import { timeInIndia } from './booking.js'
import { formatMoney } from './format.js'

const CITY_CODES = {
  ahmedabad: 'AMD',
  bengaluru: 'BLR',
  bangalore: 'BLR',
  chennai: 'MAA',
  delhi: 'DEL',
  'new delhi': 'NDLS',
  goa: 'GOA',
  hubballi: 'UBL',
  hubli: 'UBL',
  hyderabad: 'HYD',
  jaipur: 'JAI',
  kochi: 'COK',
  kolkata: 'CCU',
  lucknow: 'LKO',
  mumbai: 'BOM',
  'navi mumbai': 'NMB',
  mysuru: 'MYS',
  mysore: 'MYS',
  nagpur: 'NGP',
  patna: 'PAT',
  pune: 'PUNE',
  surat: 'STV',
  varanasi: 'BSB',
}

export function cityCode(city) {
  const clean = (city ?? '').trim()
  if (!clean) return '---'
  const mapped = CITY_CODES[clean.toLowerCase()]
  if (mapped) return mapped
  const letters = clean.replace(/[^a-zA-Z]/g, '')
  return (letters || clean).slice(0, 3).toUpperCase()
}

function dateInIndia(when) {
  return new Date(when).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  })
}

function formatPassenger(places) {
  const names = places.map((p) => p.passenger?.name?.trim()).filter(Boolean)
  if (names.length === 0) return 'Confirmed traveller'
  if (names.length === 1) return names[0]
  return `${names[0]} +${names.length - 1} more`
}

export function toConfirmedProps(kind, booking) {
  const { trip } = booking
  const places = kind === 'bus' ? booking.seats : booking.travellers
  const seat =
    kind === 'bus'
      ? booking.seats.map((s) => s.label).join(', ')
      : `${booking.classCode} · ${booking.travellers.map((t) => t.berth).join(', ')}`

  return {
    mode: kind,
    fromCode: cityCode(trip.from),
    fromCity: trip.from,
    toCode: cityCode(trip.to),
    toCity: trip.to,
    pnr: booking.pnr ?? `Booking #${booking.id}`,
    date: dateInIndia(trip.departsAt),
    time: timeInIndia(trip.departsAt),
    seat,
    passenger: formatPassenger(places),
    amount: booking.amountPaise > 0 ? formatMoney(booking.amountPaise) : 'Free',
  }
}

function formatTicketNumbers(ticketNumbers) {
  if (!Array.isArray(ticketNumbers) || ticketNumbers.length === 0) return 'Issued'
  return ticketNumbers.map((n) => `#${n}`).join(', ')
}

export function toEventConfirmedProps(order, userEmail) {
  return {
    mode: 'event',
    pill: order.pool === 'lottery' ? 'Lucky Draw' : 'Event Ticket',
    pnr: `Order #${order.id}`,
    eventName: order.eventName,
    ticketNumbers: formatTicketNumbers(order.ticketNumbers),
    date: dateInIndia(order.paidAt ?? order.createdAt ?? Date.now()),
    seat: String(order.quantity),
    passenger: userEmail?.trim() || 'Confirmed buyer',
    amount: formatMoney(order.amountPaise),
  }
}

export function didTransitionToPaid(previousStatus, latestOrder) {
  return previousStatus === 'pending' && latestOrder?.status === 'paid'
}
