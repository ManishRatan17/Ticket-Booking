import { expect, test } from 'vitest'
import { THEME_KEY, applyTheme, readTheme, saveTheme, toggleTheme } from './colorScheme.js'

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  }
}

test('readTheme defaults to dark and respects valid saved values', () => {
  expect(readTheme(memoryStorage())).toBe('dark')
  expect(readTheme(memoryStorage({ [THEME_KEY]: 'light' }))).toBe('light')
  expect(readTheme(memoryStorage({ [THEME_KEY]: 'bogus' }))).toBe('dark')
})

test('toggleTheme flips between dark and light', () => {
  expect(toggleTheme('dark')).toBe('light')
  expect(toggleTheme('light')).toBe('dark')
})

test('saveTheme and applyTheme update storage and dataset', () => {
  const storage = memoryStorage()
  const root = { dataset: {} }
  saveTheme('light', storage)
  applyTheme('light', root)
  expect(readTheme(storage)).toBe('light')
  expect(root.dataset.theme).toBe('light')
})
