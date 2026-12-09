import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SPLASH_STRIP_LENGTH, buildRandomStrip, startSplashRun } from './splash.js'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

test('buildRandomStrip puts 15 filler words before the final category item', () => {
  const strip = buildRandomStrip({ id: 'train', label: 'TRAIN' }, () => 0.5)
  expect(strip).toHaveLength(SPLASH_STRIP_LENGTH)
  expect(strip.slice(0, -1).every((item) => item.type === 'word')).toBe(true)
  expect(strip.at(-1)).toEqual({ type: 'final', id: 'train', text: 'TRAIN' })
})

test('waits at least minMs even when authReady is already true', () => {
  const onExit = vi.fn()
  const onDone = vi.fn()
  startSplashRun({ authReady: true, minMs: 2200, maxMs: 4000, exitMs: 400, onExit, onDone })

  vi.advanceTimersByTime(2199)
  expect(onExit).not.toHaveBeenCalled()

  vi.advanceTimersByTime(1)
  expect(onExit).toHaveBeenCalledTimes(1)
  expect(onDone).not.toHaveBeenCalled()

  vi.advanceTimersByTime(400)
  expect(onDone).toHaveBeenCalledTimes(1)
})

test('waits for authReady after minMs, capped at maxMs', () => {
  const onExit = vi.fn()
  const onDone = vi.fn()
  const run = startSplashRun({ authReady: false, minMs: 2200, maxMs: 4000, exitMs: 400, onExit, onDone })

  vi.advanceTimersByTime(3000)
  expect(onExit).not.toHaveBeenCalled()

  run.setAuthReady(true)
  expect(onExit).toHaveBeenCalledTimes(1)

  vi.advanceTimersByTime(400)
  expect(onDone).toHaveBeenCalledTimes(1)
})

test('caps at maxMs if auth never settles', () => {
  const onExit = vi.fn()
  const onDone = vi.fn()
  startSplashRun({ authReady: false, minMs: 2200, maxMs: 4000, exitMs: 400, onExit, onDone })

  vi.advanceTimersByTime(4000)
  expect(onExit).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(400)
  expect(onDone).toHaveBeenCalledTimes(1)
})

test('skip is ignored while loading and exits immediately once authReady', () => {
  const onExit = vi.fn()
  const onDone = vi.fn()
  const run = startSplashRun({ authReady: false, minMs: 2200, maxMs: 4000, exitMs: 400, onExit, onDone })

  vi.advanceTimersByTime(300)
  run.skip()
  expect(onExit).not.toHaveBeenCalled()
  expect(onDone).not.toHaveBeenCalled()

  run.setAuthReady(true)
  expect(onExit).not.toHaveBeenCalled()

  run.skip()
  expect(onExit).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(400)
  expect(onDone).toHaveBeenCalledTimes(1)
})
