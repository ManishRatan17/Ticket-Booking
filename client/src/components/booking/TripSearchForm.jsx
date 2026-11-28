// From / to / date (and, for trains, a class): the search form of both booking pages. The city boxes
// suggest the upcoming routes (GET /api/{bus|train}/routes); any text can still be typed.
import { useState } from 'react'
import { CLASS_NAMES, PAST_DATE_MESSAGE, isPastTravelDate, todayInIndia, tomorrowInIndia } from '../../lib/booking.js'
import { Icon } from '../Icon.jsx'

// variant 'panel': the home page's floating search panel (no card of its own).
export function TripSearchForm({ routes = [], initial = {}, withClass = false, busy = false, variant = 'card', onSearch }) {
  const [form, setForm] = useState({ from: '', to: '', date: tomorrowInIndia(), classCode: '', ...initial })
  const [error, setError] = useState(null)
  const fromCities = [...new Set(routes.map((r) => r.from))]
  const toCities = [...new Set(routes.filter((r) => !form.from || r.from.toLowerCase() === form.from.trim().toLowerCase()).map((r) => r.to))]
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })

  function submit(e) {
    e.preventDefault()
    const from = form.from.trim()
    const to = form.to.trim()
    if (from.length < 2 || to.length < 2) return setError('Enter where you leave from and where you are going.')
    if (from.toLowerCase() === to.toLowerCase()) return setError('From and to must be different places.')
    if (!form.date) return setError('Choose a travel date.')
    if (isPastTravelDate(form.date)) return setError(PAST_DATE_MESSAGE)
    setError(null)
    onSearch({ from, to, date: form.date, classCode: form.classCode || undefined })
  }

  function swap() {
    setForm({ ...form, from: form.to, to: form.from })
  }

  return (
    <form className={`trip-search${variant === 'panel' ? ' trip-search--panel' : ''}`} onSubmit={submit} noValidate>
      <div className={`trip-search__fields${withClass ? ' trip-search__fields--class' : ''}`}>
        <div className="field field--boxed">
          <Icon name="pin" />
          <div className="field__body">
            <label htmlFor="from">From</label>
            <input id="from" list="from-cities" value={form.from} onChange={set('from')} autoComplete="off" placeholder="City" />
          </div>
          <datalist id="from-cities">
            {fromCities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button type="button" className="trip-search__swap" onClick={swap} aria-label="Swap from and to">
            <Icon name="swap" />
          </button>
        </div>
        <div className="field field--boxed">
          <Icon name="flag" />
          <div className="field__body">
            <label htmlFor="to">To</label>
            <input id="to" list="to-cities" value={form.to} onChange={set('to')} autoComplete="off" placeholder="City" />
          </div>
          <datalist id="to-cities">
            {toCities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="field field--boxed">
          <Icon name="calendar" />
          <div className="field__body">
            <label htmlFor="date">Travel date</label>
            <input id="date" type="date" min={todayInIndia()} value={form.date} onChange={set('date')} />
          </div>
        </div>
        {withClass && (
          <div className="field field--boxed">
            <Icon name="seat" />
            <div className="field__body">
              <label htmlFor="classCode">Class</label>
              <select id="classCode" value={form.classCode} onChange={set('classCode')}>
                <option value="">Any class</option>
                {Object.entries(CLASS_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} · {name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <button type="submit" className="button trip-search__submit" disabled={busy}>
          <Icon name="search" />
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>
      {error && <p className="field-error">{error}</p>}
      {routes.length > 0 && (
        <p className="muted trip-search__hint">
          Popular:{' '}
          {routes.slice(0, 4).map((r, i) => (
            <span key={`${r.from}-${r.to}`}>
              {i > 0 && ' · '}
              <button type="button" className="button-link" onClick={() => setForm({ ...form, from: r.from, to: r.to })}>
                {r.from} → {r.to}
              </button>
            </span>
          ))}
        </p>
      )}
    </form>
  )
}
