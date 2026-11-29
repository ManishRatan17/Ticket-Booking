// The timing of one category transition, without React (so it can be tested with fake timers).

// The animation plays at least MIN (even when the data is already there: no flash), keeps playing
// while the data loads, and at MAX gives way to a plain "Still loading…" message.
export const TRANSITION_MIN_MS = 1300
export const TRANSITION_MAX_MS = 10_000

// A category's pass (lib/categories.js) as the run needs it: when the first pass ends, and how long each takes.
export function passTiming({ passStartMs, passMs }) {
  return { firstEndMs: passStartMs + passMs, periodMs: passMs }
}

//   start ──► load() at once, while the animation plays
//   ready  = the data has arrived AND the animation has played for minMs      → onReady(data)
//   maxMs  and still no data  → onPhase('waiting'): the animation stops, a normal loading state shows
//   error  → onPhase('error', error), but never before minMs (the animation isn't cut short);
//            retry() loads again (showing the normal loading state), cancel() stops everything
//   pass   (optional, the train): { firstEndMs, periodMs }. While the scene animates, the page opens only
//            when the train has FINISHED a pass, signalled by the animation itself (passEnded(), from the
//            browser's animationiteration event: no guessing when the animation really started). If that
//            signal never comes (a background tab), it opens anyway one pass + 0.5 s later.
export const PASS_SAFETY_MS = 500
export function startTransitionRun({ load, minMs, maxMs, pass = null, onPhase, onReady, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let stopped = false
  let minPassed = false
  let animating = true // false once the animation gave way to "Still loading…" (maxMs)
  let waitingForPass = false
  let outcome = null // null while loading, then { data } or { error }
  let attempt = 0 // answers from an earlier attempt (before a retry) are ignored
  const timers = []

  function stop() {
    stopped = true
    timers.forEach(clearTimer)
  }

  function open() {
    stop()
    onReady(outcome.data)
  }

  function settle() {
    if (stopped || !minPassed || !outcome || waitingForPass) return
    if (outcome.error) {
      onPhase('error', outcome.error)
      return
    }
    if (pass && animating) {
      // wait for the train to finish its pass (passEnded), with a safety net
      waitingForPass = true
      timers.push(setTimer(() => !stopped && open(), pass.periodMs + PASS_SAFETY_MS))
      return
    }
    open()
  }

  function loadNow() {
    const mine = ++attempt
    outcome = null
    Promise.resolve()
      .then(load)
      .then(
        (data) => {
          if (mine !== attempt) return
          outcome = { data }
          settle()
        },
        (error) => {
          if (mine !== attempt) return
          outcome = { error }
          settle()
        },
      )
  }

  timers.push(
    setTimer(() => {
      minPassed = true
      settle()
    }, minMs),
  )
  timers.push(
    setTimer(() => {
      if (stopped || outcome) return
      animating = false
      onPhase('waiting')
    }, maxMs),
  )
  loadNow()

  return {
    retry() {
      if (stopped || !outcome?.error) return
      onPhase('waiting')
      loadNow()
    },
    // the scene's animation finished a pass (the train has left the screen): open now if we're waiting
    passEnded() {
      if (stopped || !waitingForPass) return
      open()
    },
    cancel: stop,
  }
}
