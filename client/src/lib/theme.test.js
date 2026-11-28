// The theme switch: what's stored, what's applied, and the fallbacks.
import { test, expect } from 'vitest'
import { applyTheme, DEFAULT_THEME, savedTheme, THEMES } from './theme.js'

const memoryStorage = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
}

test('9 themes, unique keys, Sketchbook (the doodle theme) is the default and first', () => {
  expect(THEMES).toHaveLength(9)
  expect(new Set(THEMES.map((t) => t.key)).size).toBe(9)
  expect(DEFAULT_THEME).toBe('sketchbook')
  expect(THEMES[0].key).toBe(DEFAULT_THEME)
})

test('applying a theme sets <html data-theme> and remembers it', () => {
  const root = { dataset: {} }
  const storage = memoryStorage()
  expect(applyTheme('comic-pop', { root, storage })).toBe('comic-pop')
  expect(root.dataset.theme).toBe('comic-pop')
  expect(savedTheme(storage)).toBe('comic-pop')
})

test('an unknown theme (or a blocked storage) falls back to the default', () => {
  const root = { dataset: {} }
  expect(applyTheme('nope', { root, storage: memoryStorage() })).toBe(DEFAULT_THEME)
  const blocked = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  expect(savedTheme(blocked)).toBe(DEFAULT_THEME)
  expect(applyTheme('aurora-glass', { root, storage: blocked })).toBe('aurora-glass')
  expect(root.dataset.theme).toBe('aurora-glass')
})
