// Who sees which shortcut in the bar, and what the account menu offers.
import { test, expect } from 'vitest'
import { ADMIN_SECTIONS, accountLinksFor, adminCanOpen, displayName, shortcutsFor } from './navigation.js'

const labels = (links) => links.map((l) => l.label)

test('a signed-in customer: Home, Events and My bookings (trains and buses are on the home page, not the bar)', () => {
  expect(labels(shortcutsFor('signed-in', 'user'))).toEqual(['Home', 'Events', 'My bookings'])
})

test('an admin: Home, Events and Admin; no booking shortcuts (admins cannot book)', () => {
  const admin = labels(shortcutsFor('signed-in', 'admin'))
  expect(admin).toEqual(['Home', 'Events', 'Admin'])
  expect(admin).not.toContain('My bookings')
})

test('signed out (or still checking): browsing shortcuts only, nothing personal', () => {
  for (const status of ['signed-out', 'loading']) {
    expect(labels(shortcutsFor(status))).toEqual(['Home', 'Events'])
  }
})

test('the account menu: bookings, account and help for customers; the console for admins', () => {
  expect(labels(accountLinksFor('user'))).toEqual(['My bookings', 'Account & devices', 'Help & requests'])
  expect(labels(accountLinksFor('admin'))).toEqual(['Admin console', 'Account & devices'])
})

test('the account button shows the name before the @', () => {
  expect(displayName('ann.sharma@example.com')).toBe('ann.sharma')
  expect(displayName('')).toBe('Account')
  expect(displayName(undefined)).toBe('Account')
  expect(displayName('@example.com')).toBe('Account')
})

test('admins stay in their console: the console and their account open; every booking page sends them away', () => {
  for (const p of ['/admin', '/admin/events', '/admin/events/7', '/admin/bus', '/admin/train/trips/3', '/account']) expect(adminCanOpen(p)).toBe(true)
  for (const p of ['/', '/events', '/events/7', '/book/train', '/book/bus/trips/3', '/orders', '/support', '/checkout/5', '/administrator']) {
    expect(adminCanOpen(p)).toBe(false)
  }
})

test('the console has its sections, each opening inside the console', () => {
  expect(labels(ADMIN_SECTIONS)).toEqual(['Overview', 'Events', 'Bus trips', 'Trains', 'Support inbox', 'Refunds', 'Restrictions', 'Users', 'System', 'Audit log'])
  for (const s of ADMIN_SECTIONS) expect(adminCanOpen(s.to)).toBe(true)
})
