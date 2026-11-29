// Opening a category: play its full-screen animation while its data loads, then navigate.
// One transition at a time: while one runs, clicks (double clicks, other cards) are ignored.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadCategory } from '../lib/categories.js'
import { errorMessage } from '../lib/errorMessages.js'
import { passTiming, startTransitionRun, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from '../lib/transitionRun.js'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function useCategoryTransition() {
  const navigate = useNavigate()
  const [active, setActive] = useState(null) // { category, phase: animating | waiting | error | leaving, error }
  const runRef = useRef(null)
  const exitTimer = useRef(null)

  // Leaving the page mid-transition: stop everything.
  useEffect(
    () => () => {
      runRef.current?.cancel()
      clearTimeout(exitTimer.current)
    },
    [],
  )

  const start = useCallback(
    (category) => {
      if (runRef.current) return
      setActive({ category, phase: 'animating', error: null })
      runRef.current = startTransitionRun({
        load: () => loadCategory(category.key),
        // the train: at least one whole pass across the screen, and never cut off halfway
        ...(category.pass && !reducedMotion()
          ? { minMs: passTiming(category.pass).firstEndMs, pass: passTiming(category.pass) }
          : { minMs: TRANSITION_MIN_MS }),
        maxMs: TRANSITION_MAX_MS,
        onPhase: (phase, error) => setActive((a) => a && { ...a, phase, error: error ? errorMessage(error) : null }),
        onReady: (data) => {
          setActive((a) => a && { ...a, phase: 'leaving' })
          exitTimer.current = setTimeout(
            () => navigate(category.path, { state: { data } }),
            reducedMotion() ? 0 : category.exitMs, // the fade into the next page (the bus drives off first)
          )
        },
      })
    },
    [navigate],
  )

  const retry = useCallback(() => runRef.current?.retry(), [])
  // the train finished a pass (its animationiteration event): the run may open the page now
  const passEnded = useCallback(() => runRef.current?.passEnded(), [])

  const cancel = useCallback(() => {
    runRef.current?.cancel()
    runRef.current = null
    clearTimeout(exitTimer.current)
    setActive(null)
  }, [])

  return { active, start, retry, cancel, passEnded }
}
