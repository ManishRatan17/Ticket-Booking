import { expect, test } from 'vitest'
import { consumeGoogleReturnTo, currentPath, loginStateFrom, safeReturnTo, saveGoogleReturnTo } from './returnTo.js'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

test('safeReturnTo keeps valid internal paths with queries and rejects unsafe or auth URLs', () => {
  expect(safeReturnTo('/book/train?from=Pune&to=Mumbai&date=2026-12-10')).toBe('/book/train?from=Pune&to=Mumbai&date=2026-12-10')
  expect(safeReturnTo('/book/bus/trips/7')).toBe('/book/bus/trips/7')
  expect(safeReturnTo('https://evil.example')).toBe('/')
  expect(safeReturnTo('//evil.example')).toBe('/')
  expect(safeReturnTo('/login')).toBe('/')
  expect(safeReturnTo('/register?foo=1')).toBe('/')
  expect(safeReturnTo(null)).toBe('/')
})

test('currentPath and loginStateFrom preserve search params and ignore auth pages', () => {
  expect(currentPath({ pathname: '/book/train', search: '?from=A&to=B' })).toBe('/book/train?from=A&to=B')
  expect(loginStateFrom({ pathname: '/book/bus/trips/4', search: '' })).toEqual({ from: '/book/bus/trips/4' })
  expect(loginStateFrom({ pathname: '/', search: '' })).toBeUndefined()
  expect(loginStateFrom({ pathname: '/login', search: '' })).toBeUndefined()
})

test('saveGoogleReturnTo and consumeGoogleReturnTo store and clear once', () => {
  const storage = memoryStorage()
  saveGoogleReturnTo('/book/train?from=Pune&to=Goa', storage)
  expect(consumeGoogleReturnTo(storage)).toBe('/book/train?from=Pune&to=Goa')
  expect(consumeGoogleReturnTo(storage)).toBe('/')
})

test('safeReturnTo strips Google login callback query params on / while keeping normal queries', () => {
  expect(safeReturnTo('/?login=cancelled')).toBe('/')
  expect(safeReturnTo('/?login=failed&reason=GOOGLE_EXCHANGE_FAILED')).toBe('/')
  expect(safeReturnTo('/?login=google')).toBe('/')
  expect(safeReturnTo('/book/train?from=Pune&to=Mumbai&date=2026-12-10')).toBe('/book/train?from=Pune&to=Mumbai&date=2026-12-10')
})
