// The search on /book/bus and /book/train: the form, then either the matching trips or (before any
// search) the upcoming trips for the next 30 days grouped by travel day. The search is kept in the
// URL (?from=…&to=…&date=…&class=…), so the back button and a shared link show the same results.
import { useMemo, useRef, useState, useEffect } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { bookingApi } from '../../api/bookings.js'
import { useAuth } from '../../auth/useAuth.js'
import { errorMessage } from '../../lib/errorMessages.js'
import { formatMoney } from '../../lib/format.js'
import { CLASS_NAMES, PAST_DATE_MESSAGE, duration, isPastTravelDate, timeInIndia } from '../../lib/booking.js'
import { UPCOMING_DAYS, groupByDay } from '../../lib/upcomingTrips.js'
import { Alert } from '../Alert.jsx'
import { TripSearchForm } from './TripSearchForm.jsx'

export function TripSearch({ kind, routes }) {
  const api = useMemo(() => bookingApi(kind), [kind])
  const [params, setParams] = useSearchParams()
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const date = params.get('date') ?? ''
  const classCode = params.get('class') ?? ''
  // an old link (or a typed URL) with a past date: explained, not searched (the server would refuse it)
  const pastDate = isPastTravelDate(date)
  const searched = Boolean(from && to && date) && !pastDate
  const key = searched ? `${kind}:${[from, to, date, classCode].join('|')}` : `${kind}:upcoming`
  const [result, setResult] = useState(null) // { key, trips, more } | { key, error }

  useEffect(() => {
    if (pastDate) return undefined
    let active = true
    api.search(searched ? { from, to, date, classCode } : {}).then(
      ({ trips, more }) => active && setResult({ key, trips, more: Boolean(more) }),
      (err) => active && setResult({ key, error: errorMessage(err) }),
    )
    return () => {
      active = false
    }
  }, [api, pastDate, searched, from, to, date, classCode, key])

  const loading = !pastDate && result?.key !== key
  const search = (q) => setParams({ from: q.from, to: q.to, date: q.date, ...(q.classCode && { class: q.classCode }) })
  const noun = kind === 'bus' ? 'bus' : 'train'
  const plural = kind === 'bus' ? 'buses' : 'trains'
  const renderCard = (trip) => (kind === 'bus' ? <BusTripCard key={trip.id} trip={trip} /> : <TrainTripCard key={trip.id} trip={trip} api={api} />)

  return (
    <div className="trip-search-section">
      <TripSearchForm key={key} routes={routes} initial={searched || pastDate ? { from, to, ...(searched && { date }), classCode } : {}} withClass={kind === 'train'} busy={searched && loading} onSearch={search} />
      {pastDate && <Alert>{PAST_DATE_MESSAGE}</Alert>}
      {!pastDate && (
        <section className="trip-results" aria-live="polite">
          {loading ? (
            <p className="muted">{searched ? `Looking for ${plural}…` : `Loading upcoming ${plural}…`}</p>
          ) : result.error ? (
            <Alert>{result.error}</Alert>
          ) : searched ? (
            result.trips.length === 0 ? (
              <div className="panel">
                <p>
                  No {plural} from <strong>{from}</strong> to <strong>{to}</strong> on {date}.
                </p>
                <p className="muted">Try another date, or one of the popular routes above.</p>
              </div>
            ) : (
              <>
                <h2 className="trip-results__title">
                  {result.trips.length} {result.trips.length > 1 ? plural : noun} · {from} → {to}
                </h2>
                <ul className="trip-list">{result.trips.map(renderCard)}</ul>
              </>
            )
          ) : result.trips.length === 0 ? (
            <div className="panel">
              <p>
                No upcoming {plural} in the next {UPCOMING_DAYS} days.
              </p>
              <p className="muted">Check back later or try another category.</p>
            </div>
          ) : (
            <>
              <h2 className="trip-results__title">Upcoming {plural}</h2>
              {groupByDay(result.trips).map((group) => (
                <div key={group.day} className="trip-day">
                  <h3 className="trip-day__title">{group.label}</h3>
                  <ul className="trip-list">{group.trips.map(renderCard)}</ul>
                </div>
              ))}
              {result.more && <p className="muted trip-results__more">Showing the next {result.trips.length} trips. Search above to narrow it down.</p>}
            </>
          )}
        </section>
      )}
    </div>
  )
}

function TripTimes({ trip }) {
  return (
    <div className="trip-card__times">
      <span className="trip-card__time">
        <strong>{timeInIndia(trip.departsAt)}</strong>
        <small>{trip.from}</small>
      </span>
      <span className="trip-card__line">
        <small>{duration(trip.departsAt, trip.arrivesAt)}</small>
      </span>
      <span className="trip-card__time trip-card__time--end">
        <strong>{timeInIndia(trip.arrivesAt)}</strong>
        <small>{trip.to}</small>
      </span>
    </div>
  )
}

function BusTripCard({ trip }) {
  return (
    <li className="trip-card trip-card--bus">
      <div className="trip-card__who">
        <span className="trip-card__badge">{trip.busNumber}</span>
        <strong>{trip.operator}</strong>
      </div>
      <TripTimes trip={trip} />
      <div className="trip-card__price">
        <strong>{formatMoney(trip.farePaise)}</strong>
        <span className={`chip${trip.seatsLeft > 0 ? '' : ' chip--full'}`}>{trip.seatsLeft > 0 ? `${trip.seatsLeft} seats left` : 'Full'}</span>
      </div>
      {trip.seatsLeft > 0 ? (
        <Link className="button button-small trip-card__action" to={`/book/bus/trips/${trip.id}`}>
          Choose seats
        </Link>
      ) : (
        <span className="button button-small button-secondary trip-card__action" aria-disabled="true">
          Full
        </span>
      )}
    </li>
  )
}

function TrainTripCard({ trip, api }) {
  const { status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [travellers, setTravellers] = useState({}) // class → how many
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const keys = useRef({}) // one Idempotency-Key per attempt: a retried click can't book twice

  async function book(cls) {
    const count = travellers[cls.code] ?? 1
    const attempt = `${cls.code}:${count}`
    keys.current[attempt] ??= crypto.randomUUID()
    setBusy(cls.code)
    setError(null)
    try {
      const { booking } = await api.hold(trip.id, { classCode: cls.code, travellers: count }, keys.current[attempt])
      navigate(`/book/train/bookings/${booking.id}`)
    } catch (err) {
      delete keys.current[attempt] // the next click is a new attempt
      setError(errorMessage(err))
      setBusy(null)
    }
  }

  return (
    <li className="trip-card trip-card--train">
      <div className="trip-card__head">
        <div className="trip-card__who">
          <span className="trip-card__badge">{trip.trainNumber}</span>
          <strong>{trip.trainName}</strong>
        </div>
        <TripTimes trip={trip} />
      </div>
      <ul className="class-list" aria-label={`Classes on ${trip.trainName}`}>
        {trip.classes.map((cls) => (
          <li key={cls.code} className="class-row">
            <span className="class-row__name">
              <strong>{cls.code}</strong> <span className="muted">{CLASS_NAMES[cls.code]}</span>
            </span>
            <span className="class-row__fare">{formatMoney(cls.farePaise)}</span>
            <span className="class-row__left">
              <span className={`chip${cls.available > 0 ? '' : ' chip--full'}`}>{cls.available > 0 ? `${cls.available} left` : 'Full'}</span>
            </span>
            {cls.available > 0 &&
              (status === 'signed-in' ? (
                <span className="class-row__book">
                  <label className="visually-hidden" htmlFor={`t${trip.id}-${cls.code}`}>
                    Travellers in {cls.code}
                  </label>
                  <select id={`t${trip.id}-${cls.code}`} value={travellers[cls.code] ?? 1} onChange={(e) => setTravellers({ ...travellers, [cls.code]: Number(e.target.value) })}>
                    {Array.from({ length: Math.min(6, cls.available) }, (_, i) => i + 1).map((k) => (
                      <option key={k} value={k}>
                        {k} {k > 1 ? 'travellers' : 'traveller'}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="button button-small" disabled={busy !== null} onClick={() => book(cls)}>
                    {busy === cls.code ? 'Holding…' : 'Book'}
                  </button>
                </span>
              ) : (
                <Link className="button button-small button-secondary class-row__book" to="/login" state={{ from: `${location.pathname}${location.search}` }}>
                  Log in to book
                </Link>
              ))}
          </li>
        ))}
      </ul>
      <Alert>{error}</Alert>
    </li>
  )
}
