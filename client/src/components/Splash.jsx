// Full-screen 4-box slot-reel splash shown on every full page load while /auth/me settles.
// Rendered into <body> via createPortal; tap/click or Escape skips it once /auth/me has loaded.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../auth/useAuth.js'
import {
  SPLASH_CATEGORIES,
  SPLASH_ITEM_HEIGHT,
  SPLASH_MIN_MS,
  SPLASH_STRIP_LENGTH,
  buildRandomStrip,
  startSplashRun,
} from '../lib/splash.js'
import './Splash.css'

function CategoryIcon({ id, size = 30 }) {
  switch (id) {
    case 'bus':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
          <circle cx="7" cy="18" r="2" />
          <path d="M9 18h5" />
          <circle cx="16" cy="18" r="2" />
        </svg>
      )
    case 'train':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="3" width="16" height="16" rx="2" />
          <path d="M4 11h16M12 3v8M8 19l-2 3M18 22l-2-3M8 15h.01M16 15h.01" />
        </svg>
      )
    case 'movies':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" />
          <path d="m6.2 5.3 3.1 3.9M12.4 3.4l3.1 4M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
      )
    case 'plane':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
        </svg>
      )
  }
}

export function Splash({ brandName = 'Flash-Sale Tickets' }) {
  const { status } = useAuth()
  const authReady = status !== 'loading'
  const [visible, setVisible] = useState(true)
  const [exiting, setExiting] = useState(false)
  const [lockedBoxes, setLockedBoxes] = useState([false, false, false, false])

  const strips = useMemo(() => SPLASH_CATEGORIES.map((cat) => buildRandomStrip(cat)), [])
  const trackRefs = useRef([])
  const runRef = useRef(null)

  useEffect(() => {
    if (!visible) return undefined
    const run = startSplashRun({
      authReady,
      onExit: () => setExiting(true),
      onDone: () => setVisible(false),
    })
    runRef.current = run

    const spinBaseMs = SPLASH_MIN_MS * 0.56
    const staggerMs = Math.min(110, SPLASH_MIN_MS * 0.045)
    const targetY = -((SPLASH_STRIP_LENGTH - 1) * SPLASH_ITEM_HEIGHT)
    const timers = []

    const rafId = requestAnimationFrame(() => {
      SPLASH_CATEGORIES.forEach((_, idx) => {
        const trackEl = trackRefs.current[idx]
        const reelDuration = spinBaseMs + idx * staggerMs
        if (trackEl) {
          trackEl.style.transition = `transform ${reelDuration}ms cubic-bezier(0.12, 0.92, 0.24, 1)`
          trackEl.style.transform = `translate3d(0, ${targetY}px, 0)`
        }
        timers.push(
          setTimeout(() => {
            setLockedBoxes((prev) => {
              const next = [...prev]
              next[idx] = true
              return next
            })
          }, reelDuration - 40),
        )
      })
    })

    return () => {
      cancelAnimationFrame(rafId)
      timers.forEach(clearTimeout)
      run.stop()
      runRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  useEffect(() => {
    runRef.current?.setAuthReady(authReady)
  }, [authReady])

  useEffect(() => {
    if (!visible || !authReady) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') runRef.current?.skip()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, authReady])

  if (!visible) return null

  return createPortal(
    <div
      className={`wsr-overlay${authReady ? ' is-ready' : ''}${exiting ? ' is-exiting' : ''}`}
      role="status"
      aria-label={`Loading ${brandName}`}
      onClick={() => authReady && runRef.current?.skip()}
    >
      <div className="wsr-brand">
        <div className="wsr-brand-badge" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
            <path d="M13 5v2M13 17v2M13 11v2" />
          </svg>
        </div>
        <span className="wsr-brand-name">{brandName}</span>
      </div>

      <div className="wsr-grid" aria-hidden="true">
        {strips.map((strip, boxIdx) => (
          <div key={SPLASH_CATEGORIES[boxIdx].id} className={`wsr-box${lockedBoxes[boxIdx] ? ' is-locked' : ''}`}>
            <div
              className="wsr-reel-track"
              ref={(el) => {
                trackRefs.current[boxIdx] = el
              }}
            >
              {strip.map((item, itemIdx) => (
                <div key={itemIdx} className="wsr-reel-item">
                  {item.type === 'word' ? (
                    <span className="wsr-filler-word">{item.text}</span>
                  ) : (
                    <>
                      <span className="wsr-final-icon" aria-hidden="true">
                        <CategoryIcon id={item.id} size={30} />
                      </span>
                      <span className="wsr-final-label">{item.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className={`wsr-hint${authReady ? '' : ' is-hidden'}`} aria-hidden={!authReady || undefined}>
        {authReady ? 'Tap or press Esc to skip' : '\u00A0'}
      </p>
    </div>,
    document.body,
  )
}
