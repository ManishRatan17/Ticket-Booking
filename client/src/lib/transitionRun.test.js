// The category transition's timing rules (fake timers: no real waiting).
import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import { PASS_SAFETY_MS, passTiming, startTransitionRun, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from './transitionRun.js'
import { findCategory } from './categories.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const after = (ms, value, fail = false) => () =>
  new Promise((resolve, reject) => setTimeout(() => (fail ? reject(value) : resolve(value)), ms))

function run(load) {
  const phases = []
  const ready = vi.fn()
  const controls = startTransitionRun({ load, minMs: 2500, maxMs: 10_000, onPhase: (p) => phases.push(p), onReady: ready })
  return { phases, ready, controls }
}

test('data at once → the page still waits for the 2.5 s animation', async () => {
  const { ready, phases } = run(async () => 'data')
  await vi.advanceTimersByTimeAsync(2499)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledWith('data')
  expect(phases).toEqual([])
})

test('data after 4 s → opens at 4 s, no "waiting" state', async () => {
  const { ready, phases } = run(after(4000, 'data'))
  await vi.advanceTimersByTimeAsync(3999)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledOnce()
  expect(phases).toEqual([])
})

test('data after 12 s → the animation stops at 10 s (normal loading), then opens at 12 s', async () => {
  const { ready, phases } = run(after(12_000, 'data'))
  await vi.advanceTimersByTimeAsync(9999)
  expect(phases).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(phases).toEqual(['waiting'])
  await vi.advanceTimersByTimeAsync(2000)
  expect(ready).toHaveBeenCalledWith('data')
})

test('an error is shown only after the minimum; Try again loads again and opens', async () => {
  let calls = 0
  const load = () => (++calls === 1 ? Promise.reject(new Error('offline')) : after(500, 'data')())
  const { ready, phases, controls } = run(load)
  await vi.advanceTimersByTimeAsync(1000)
  expect(phases).toEqual([])
  await vi.advanceTimersByTimeAsync(1500)
  expect(phases).toEqual(['error'])

  controls.retry()
  expect(phases).toEqual(['error', 'waiting'])
  await vi.advanceTimersByTimeAsync(500)
  expect(ready).toHaveBeenCalledWith('data')
  expect(calls).toBe(2)
})

test('cancel → nothing happens afterwards; retry without an error does nothing', async () => {
  const { ready, phases, controls } = run(after(1000, 'data'))
  controls.retry() // no error yet
  controls.cancel()
  await vi.advanceTimersByTimeAsync(20_000)
  expect(ready).not.toHaveBeenCalled()
  expect(phases).toEqual([])
})

test('opens exactly once, even if the data and the minimum arrive together', async () => {
  const { ready } = run(after(2500, 'data'))
  await vi.advanceTimersByTimeAsync(15_000)
  expect(ready).toHaveBeenCalledOnce()
})

// The site's real timing (the user's rule: at least 1.3 s, at most 10 s, until the data is there).
function realRun(load) {
  const phases = []
  const ready = vi.fn()
  startTransitionRun({ load, minMs: TRANSITION_MIN_MS, maxMs: TRANSITION_MAX_MS, onPhase: (p) => phases.push(p), onReady: ready })
  return { phases, ready }
}

test('the site plays the animation at least 1.3 s and at most 10 s', () => {
  expect(TRANSITION_MIN_MS).toBe(1300)
  expect(TRANSITION_MAX_MS).toBe(10_000)
})

test('real timing: data already there → the page opens at 1.3 s, not before', async () => {
  const { ready, phases } = realRun(async () => 'data')
  await vi.advanceTimersByTimeAsync(1299)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledWith('data')
  expect(phases).toEqual([])
})

test('real timing: data after 7 s → the animation plays the whole 7 s, then the page opens', async () => {
  const { ready, phases } = realRun(after(7000, 'data'))
  await vi.advanceTimersByTimeAsync(6999)
  expect(ready).not.toHaveBeenCalled()
  expect(phases).toEqual([]) // still animating: no "Still loading…" yet
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledWith('data')
})

test('real timing: no data by 10 s → the animation gives way to "Still loading…", the page still opens when it arrives', async () => {
  const { ready, phases } = realRun(after(14_000, 'data'))
  await vi.advanceTimersByTimeAsync(9999)
  expect(phases).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(phases).toEqual(['waiting'])
  await vi.advanceTimersByTimeAsync(4000)
  expect(ready).toHaveBeenCalledWith('data')
})

// The train: the page opens only when the train has passed from one end to the other. The browser tells
// us (animationiteration → passEnded()); here a timer plays the browser, a pass ending every 2 s from 2.35 s.
function trainRun(load, { passEvents = true } = {}) {
  const phases = []
  const ready = vi.fn()
  const pass = passTiming(findCategory('train').pass)
  const run = startTransitionRun({ load, minMs: pass.firstEndMs, maxMs: TRANSITION_MAX_MS, pass, onPhase: (p) => phases.push(p), onReady: ready })
  if (passEvents) {
    const tick = (at) => setTimeout(() => {
      run.passEnded()
      tick(pass.periodMs)
    }, at)
    tick(pass.firstEndMs + 1) // the event comes just after the timer (the animation starts a moment after the click)
  }
  return { phases, ready, pass }
}

test('the train: one pass is 2 s starting at 0.35 s, so the first pass ends at 2.35 s', () => {
  expect(passTiming(findCategory('train').pass)).toEqual({ firstEndMs: 2350, periodMs: 2000 })
})

test('the train: data already there → the page opens when the first pass ends, not before', async () => {
  const { ready } = trainRun(async () => 'data')
  await vi.advanceTimersByTimeAsync(2350)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledWith('data')
})

test('the train: data arriving halfway through the second pass → the page waits for that pass to finish', async () => {
  const { ready } = trainRun(after(3000, 'data'))
  await vi.advanceTimersByTimeAsync(4350)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1) // the second pass ends (its event)
  expect(ready).toHaveBeenCalledWith('data')
})

test('the train: no pass signal at all (a background tab) → it still opens, one pass + 0.5 s after it could have', async () => {
  const { ready } = trainRun(async () => 'data', { passEvents: false })
  await vi.advanceTimersByTimeAsync(2350 + 2000 + PASS_SAFETY_MS - 1)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ready).toHaveBeenCalledWith('data')
})

test('the train: no data by 10 s → "Still loading…"; when it arrives then, the page opens at once (no train to wait for)', async () => {
  const { ready, phases } = trainRun(after(11_000, 'data'))
  await vi.advanceTimersByTimeAsync(10_000)
  expect(phases).toEqual(['waiting'])
  await vi.advanceTimersByTimeAsync(1000)
  expect(ready).toHaveBeenCalledWith('data')
})

test('the train: a pass ending before anything is ready changes nothing', async () => {
  const { ready } = trainRun(after(6000, 'data')) // passes end at 2.35 and 4.35 s with no data yet
  await vi.advanceTimersByTimeAsync(6000)
  expect(ready).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(351) // the third pass ends at 6.35 s
  expect(ready).toHaveBeenCalledWith('data')
})

test('other categories have no pass: they keep the plain 1.3 s minimum', () => {
  for (const key of ['bus', 'movie', 'flight']) expect(findCategory(key).pass).toBeUndefined()
})
