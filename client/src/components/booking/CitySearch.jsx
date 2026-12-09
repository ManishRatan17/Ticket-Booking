// A From / To box that suggests as you type (the ARIA 1.2 "combobox" pattern, so screen readers announce
// it): routes with the trains (or bus operators) on each, and trains found by name or number. The
// suggestions come from lib/citySuggestions.js; choosing one calls onPick (the form fills From AND To).
// Any other text can still be typed. Keys: ↓ / ↑ move, Enter picks, Escape or Tab closes; a tap picks,
// a tap outside closes (useDismiss). children: extra buttons inside the box (the swap button).
import { useEffect, useRef, useState } from 'react'
import { useDismiss } from '../../hooks/useDismiss.js'
import { Icon } from '../Icon.jsx'

export function CitySearch({ id, label, icon, value, onChange, options, onPick, placeholder = 'City', children }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const ref = useRef(null)
  const listId = `${id}-suggestions`
  const hasText = value.trim().length > 0
  const shown = open && hasText && options.length > 0
  const current = active < options.length ? active : -1
  const optionId = (i) => `${id}-option-${i}`

  function close() {
    setOpen(false)
    setActive(-1)
  }
  useDismiss(ref, shown, close)

  // keep the highlighted suggestion in view when the arrow keys move past the list's edge
  useEffect(() => {
    if (shown && current >= 0) document.getElementById(optionId(current))?.scrollIntoView?.({ block: 'nearest' })
  })

  function pick(option) {
    onPick(option)
    close()
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      if (!hasText) return
      e.preventDefault()
      setOpen(true)
      setActive(shown ? (current + 1) % options.length : 0)
    } else if (e.key === 'ArrowUp' && shown) {
      e.preventDefault()
      setActive(current <= 0 ? options.length - 1 : current - 1)
    } else if (e.key === 'Enter' && shown && current >= 0) {
      e.preventDefault() // pick the suggestion instead of sending the form
      pick(options[current])
    } else if (e.key === 'Escape' && shown) {
      e.preventDefault()
      close()
    } else if (e.key === 'Tab') {
      close()
    }
  }

  return (
    <div className="field field--boxed city-search" ref={ref}>
      <Icon name={icon} />
      <div className="field__body">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && current >= 0 ? optionId(current) : undefined}
          value={value}
          onChange={(e) => {
            const next = e.target.value
            onChange(next)
            setOpen(next.trim().length > 0)
            setActive(-1)
          }}
          onFocus={() => hasText && setOpen(true)}
          onClick={() => hasText && setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          placeholder={placeholder}
        />
      </div>
      {children}
      {shown && (
        <ul id={listId} role="listbox" aria-label={`${label}: suggestions`} className="city-search__list">
          {options.map((o, i) => (
            <li
              key={o.key}
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              className={`city-search__option${i === current ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()} // keep the focus in the box
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o)}
            >
              <Icon name={o.icon} />
              <span className="city-search__text">
                <span className="city-search__label">
                  {o.label}
                  {o.meta && <small>{o.meta}</small>}
                </span>
                {o.detail && <span className="city-search__detail">{o.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="visually-hidden" aria-live="polite">
        {shown ? `${options.length} ${options.length === 1 ? 'suggestion' : 'suggestions'}` : ''}
      </p>
    </div>
  )
}
