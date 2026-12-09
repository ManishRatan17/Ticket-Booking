// Pure timing and reel-strip helpers for the 4-box slot-reel splash screen.
// No React or DOM here so it can be tested deterministically with fake timers.
export const SPLASH_MIN_MS = 2200
export const SPLASH_MAX_MS = 4000
export const SPLASH_EXIT_MS = 400
export const SPLASH_ITEM_HEIGHT = 128
export const SPLASH_STRIP_LENGTH = 16

export const SPLASH_CATEGORIES = [
  { id: 'bus', label: 'BUS' },
  { id: 'train', label: 'TRAIN' },
  { id: 'movies', label: 'MOVIES' },
  { id: 'plane', label: 'PLANE' },
]

const FILLER_WORDS = [
  'BOOK',
  'TICKETS',
  'FAST',
  'SEAT',
  'PASS',
  'LIVE',
  'EXPRESS',
  'NOW',
  'TRIP',
  'EASY',
  'DIRECT',
  'GO',
  'SHOW',
  'ROUTE',
  'INSTANT',
]

export function buildRandomStrip(category, random = Math.random) {
  const pool = [...FILLER_WORDS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const filler = Array.from({ length: SPLASH_STRIP_LENGTH - 1 }, (_, idx) => ({
    type: 'word',
    text: pool[idx % pool.length],
  }))
  return [...filler, { type: 'final', id: category.id, text: category.label }]
}

// Plays at least minMs (clamped to 1.2–4.0 s), waits for authReady up to maxMs,
// and lets tap/Escape skip immediately.
export function startSplashRun({
  authReady = false,
  minMs = SPLASH_MIN_MS,
  maxMs = SPLASH_MAX_MS,
  exitMs = SPLASH_EXIT_MS,
  onExit,
  onDone,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  const clampedMin = Math.min(4000, Math.max(1200, minMs))
  let ready = authReady
  let minPassed = false
  let exited = false
  let stopped = false
  const timers = []

  function finish() {
    if (exited || stopped) return
    exited = true
    timers.forEach(clearTimer)
    onExit?.()
    if (exitMs <= 0) {
      stopped = true
      onDone?.()
      return
    }
    timers.push(
      setTimer(() => {
        if (stopped) return
        stopped = true
        onDone?.()
      }, exitMs),
    )
  }

  function tryFinish() {
    if (minPassed && ready) finish()
  }

  timers.push(
    setTimer(() => {
      minPassed = true
      tryFinish()
    }, clampedMin),
  )

  timers.push(
    setTimer(() => {
      finish()
    }, maxMs),
  )

  return {
    setAuthReady(next) {
      ready = next
      tryFinish()
    },
    skip() {
      if (!ready) return
      finish()
    },
    stop() {
      stopped = true
      timers.forEach(clearTimer)
    },
  }
}
