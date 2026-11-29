// From / to / date (and, for trains, a class): the search form of both booking pages and the home page.
// The From / To boxes (CitySearch) suggest the upcoming routes with their trains or bus operators, and find a
// train by its name or number (GET /api/{bus|train}/routes, lib/citySuggestions.js); any text can still be typed.
import { useState } from 'react'
import { CLASS_NAMES, PAST_DATE_MESSAGE, isPastTravelDate, todayInIndia, tomorrowInIndia } from '../../lib/booking.js'
import { suggestCities } from '../../lib/citySuggestions.js'
import { Icon } from '../Icon.jsx'
import { CitySearch } from './CitySearch.jsx'

// variant 'panel': the home page's floating search panel (no card of its own).
export function TripSearchForm({ routes = [], initial = {}, withClass = false, busy = false, variant = 'card', onSearch }) {
  const [form, setForm] = useState({ from: '', to: '', date: tomorrowInIndia(), classCode: '', ...initial })
  const [error, setError] = useState(null)
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })
  const setText = (name) => (value) => setForm((f) => ({ ...f, [name]: value }))
  // a suggestion (a route, or a train / bus operator on one) fills both places
  const pickRoute = (option) => setForm((f) => ({ ...f, from: option.from, to: option.to }))
  const placeholder = withClass ? 'City or train' : 'City or operator'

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
        <CitySearch
          id="from"
          label="From"
          icon="pin"
          value={form.from}
          onChange={setText('from')}
          options={suggestCities(routes, { field: 'from', text: form.from })}
          onPick={pickRoute}
          placeholder={placeholder}
        >
          <button type="button" className="trip-search__swap" onClick={swap} aria-label="Swap from and to">
            <Icon name="swap" />
          </button>
        </CitySearch>
        <CitySearch
          id="to"
          label="To"
          icon="flag"
          value={form.to}
          onChange={setText('to')}
          options={suggestCities(routes, { field: 'to', text: form.to, from: form.from })}
          onPick={pickRoute}
          placeholder={placeholder}
        />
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
