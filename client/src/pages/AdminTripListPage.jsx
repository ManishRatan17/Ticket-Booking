// Admin → Bus trips / Trains: every trip with its numbers (sold, bookings, money kept), in tabs Upcoming ·
// Departed · Cancelled (kept in the address), and the form to add one. Each trip opens its detail page.
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { adminTrips } from '../api/bookings.js'
import { withFreshRole } from '../api/admin.js'
import { Alert } from '../components/Alert.jsx'
import { Icon } from '../components/Icon.jsx'
import { BusTripForm, TrainTripForm } from '../components/admin/TripForms.jsx'
import { errorMessage } from '../lib/errorMessages.js'
import { formatDate, formatMoney } from '../lib/format.js'
import { TRIP_STATUS, TRIP_TABS, tripTitle } from '../lib/adminTrips.js'

export function AdminTripListPage({ kind }) {
  const [params, setParams] = useSearchParams()
  const status = TRIP_TABS.some((t) => t.key === params.get('status')) ? params.get('status') : 'upcoming'
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(params.get('add') === '1')

  const load = useCallback(() => {
    withFreshRole(() => adminTrips(kind).list(status)).then(
      (r) => {
        setTrips(r.trips)
        setError(null)
      },
      (err) => setError(errorMessage(err)),
    )
  }, [kind, status])
  useEffect(() => {
    load()
  }, [load])

  const Form = kind === 'bus' ? BusTripForm : TrainTripForm
  const noun = kind === 'bus' ? 'bus trip' : 'train'
  return (
    <section className="console-page">
      <header className="console-page__header">
        <div>
          <h1>{kind === 'bus' ? 'Bus trips' : 'Trains'}</h1>
          <p className="muted">Sales, bookings and money for every {noun}. Open one to see its passengers or cancel it.</p>
        </div>
        <div className="console-actions">
          <button type="button" className="button button-small" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Icon name="plus" />
            {adding ? 'Close the form' : `Add a ${noun}`}
          </button>
        </div>
      </header>

      {adding && (
        <div className="console-form">
          <Form
            onCreated={() => {
              setParams({})
              load()
            }}
          />
        </div>
      )}

      <div className="tab-bar" role="tablist" aria-label="Which trips">
        {TRIP_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={status === t.key}
            className={`tab-bar__tab${status === t.key ? ' is-active' : ''}`}
            onClick={() => setParams(t.key === 'upcoming' ? {} : { status: t.key })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Alert>{error}</Alert>

      {trips === null && !error ? (
        <p className="muted">Loading…</p>
      ) : trips?.length === 0 ? (
        <div className="empty-state">
          <p>No {status} {noun}s.</p>
        </div>
      ) : trips?.length > 0 ? (
        <div className="table-wrap">
          <table className="admin-table trip-table">
            <thead>
              <tr>
                <th>Trip</th>
                <th>Departs</th>
                <th>Sold</th>
                <th>Bookings</th>
                <th>Money kept</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id}>
                  <td>
                    <Link to={`/admin/${kind}/trips/${t.id}`} className="trip-table__name">
                      {t.from} → {t.to}
                    </Link>
                    <span className="muted">{tripTitle(t)}</span>
                  </td>
                  <td>{formatDate(t.departsAt)}</td>
                  <td>
                    <span className="trip-table__sold">
                      {t.sold} / {t.capacity}
                    </span>
                    <span className="availability" aria-hidden="true">
                      <span style={{ width: `${t.capacity ? Math.round((t.sold / t.capacity) * 100) : 0}%` }} />
                    </span>
                  </td>
                  <td>{t.activeBookings}</td>
                  <td>{formatMoney(t.revenuePaise)}</td>
                  <td>
                    <span className={`pill pill--${TRIP_STATUS[t.status].tone}`}>{TRIP_STATUS[t.status].text}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
