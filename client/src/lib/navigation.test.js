// Who sees which shortcut in the bar, and what the account menu offers.
import { test, expect } from 'vitest'
import { accountLinksFor, displayName, shortcutsFor } from './navigation.js'

const labels = (links) => links.map((l) => l.label)

test('a signed-in customer: Home, Trains, Buses, Events and My bookings as shortcuts', () => {
  expect(labels(shortcutsFor('signed-in', 'user'))).toEqual(['Home', 'Trains', 'Buses', 'Events', 'My bookings'])
})

test('an admin: Home, Events and Admin; no booking shortcuts (admins cannot book)', () => {
  const admin = labels(shortcutsFor('signed-in', 'admin'))
  expect(admin).toEqual(['Home', 'Events', 'Admin'])
  expect(admin).not.toContain('My bookings')
})

test('signed out (or still checking): browsing shortcuts only, nothing personal', () => {
  for (const status of ['signed-out', 'loading']) {
    expect(labels(shortcutsFor(status))).toEqual(['Home', 'Trains', 'Buses', 'Events'])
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
