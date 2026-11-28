// The 🎨 button (bottom right, every page): try the themes live. Each swatch carries its own
// data-theme, so it shows that theme's colours whatever theme the page is in.
import { useEffect, useRef, useState } from 'react'
import { applyTheme, savedTheme, THEMES } from '../lib/theme.js'
import './ThemePicker.css'

export function ThemePicker() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState(savedTheme)
  const box = useRef(null)

  // Close on Escape or a click outside.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    const onClick = (e) => box.current && !box.current.contains(e.target) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  function choose(key) {
    setCurrent(applyTheme(key))
  }

  return (
    <div className="theme-picker" ref={box}>
      {open && (
        <div className="theme-picker__panel" role="dialog" aria-label="Choose a theme">
          <p className="theme-picker__title">Theme preview</p>
          <div className="theme-picker__grid">
            {THEMES.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`theme-option${t.key === current ? ' is-current' : ''}`}
                aria-pressed={t.key === current}
                onClick={() => choose(t.key)}
              >
                <span className="theme-swatch" data-theme={t.key} aria-hidden="true">
                  <span className="theme-swatch__bar" />
                  <span className="theme-swatch__card">
                    <span className="theme-swatch__dot" />
                  </span>
                </span>
                <span className="theme-option__name">{t.name}</span>
                <span className="theme-option__mood">{t.mood}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        className="theme-picker__toggle"
        aria-expanded={open}
        aria-label={open ? 'Close the theme picker' : 'Choose a theme'}
        title="Choose a theme"
        onClick={() => setOpen(!open)}
      >
        🎨
      </button>
    </div>
  )
}
