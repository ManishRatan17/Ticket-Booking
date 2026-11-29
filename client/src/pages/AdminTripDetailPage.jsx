// Admin → one bus trip or train: its numbers, every booking with its passengers, and cancelling the trip
// (every booking cancelled, every paid one refunded: server admin.trips.js).
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { adminTrips } from '../api/bookings.js'
import { withFreshRole } from '../api/admin.js'
import { Alert } from '../components/Alert.jsx'
import { BackLink } from '../components/BackLink.jsx'
import { Icon } from '../components/Icon.jsx'
import { errorMessage } from '../lib/errorMessages.js'
import { formatDate, formatMoney } from '../lib/format.js'
import { seatName } from '../lib/booking.js'
import { cancelWarning, TRIP_STATUS, tripTitle } from '../lib/adminTrips.js'
import { NotFoundPage } from './NotFoundPage.jsx'

const BOOKING_STATUS = {
  held: { text: 'Held', tone: 'warning' },
  confirmed: { text: 'Confirmed', tone: 'success' },
  cancelled: { text: 'Cancelled', tone: 'danger' },
  expired: { text: 'Expired', tone: 'info' },
}
const GENDER = { female: 'F', male: 'M', other: 'O' }

export function AdminTripDetailPage() {
  const { kind, id } = useParams()
  const valid = kind === 'bus' || kind === 'train'
  const [data, setData] = useState(null) // { trip, bookings }
  const [error, setError] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  const load = useCallback(() => {
    if (!valid) return
    withFreshRole(() => adminTrips(kind).get(id)).then(
      (r) => setData(r),
      (err) => setError(errorMessage(err)),
    )
  }, [kind, id, valid])
  useEffect(() => {
    load()
  }, [load])

  if (!valid) return <NotFoundPage />
  const back = <BackLink to={`/admin/${kind}`}>{kind === 'bus' ? 'Bus trips' : 'Trains'}</BackLink>
  if (!data) {
    return (
      <section className="console-page">
        {back}
        <Alert>{error}</Alert>
        {!error && <p className="muted">Loading…</p>}
      </section>
    )
  }

  const { trip, bookings } = data
  const warn = cancelWarning(trip, bookings)
  const place = kind === 'bus' ? (trip.berthType === 'sleeper' ? 'berths' : 'seats') : 'berths'

  async function cancelTrip(e) {
    e.preventDefault()
    if (reason.trim().length < 3) return setError('Say why the trip is cancelled (at least 3 characters): the customers are told.')
    const sure = window.confirm(
      `Cancel this ${kind === 'bus' ? 'bus trip' : 'train'}? ${warn.active} booking(s) will be cancelled${warn.paid ? ` and ${warn.paid} paid one(s) refunded (${formatMoney(warn.refundPaise)})` : ''}. This can't be undone.`,
    )
    if (!sure) return
    setBusy(true)
    setError(null)
    try {
      const result = await adminTrips(kind).cancel(id, reason.trim())
      setData(result)
      setNotice(`Cancelled. ${result.refundsStarted} refund(s) started.`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="console-page">
      {back}
      <header className="console-page__header">
        <div>
          <p className="ticket__kicker">{tripTitle(trip)}</p>
          <h1>
            {trip.from} → {trip.to}
          </h1>
          <p className="muted">
            Departs {formatDate(trip.departsAt)} · <span className={`pill pill--${TRIP_STATUS[trip.status].tone}`}>{TRIP_STATUS[trip.status].text}</span>
          </p>
        </div>
      </header>
      <Alert kind="success">{notice}</Alert>
      <Alert>{error}</Alert>
      {trip.status === 'cancelled' && (
        <Alert kind="info">
          Cancelled {formatDate(trip.cancelledAt)}: {trip.cancelReason}
        </Alert>
      )}

      <div className="console-stats">
        <div className="console-stat">
          <span className="console-stat__icon">
            <Icon name={kind === 'bus' ? 'bus' : 'train'} />
          </span>
          <span className="console-stat__label">{place} sold</span>
          <strong className="console-stat__value">
            {trip.sold} / {trip.capacity}
          </strong>
        </div>
        <div className="console-stat">
          <span className="console-stat__icon">
            <Icon name="ticket" />
          </span>
          <span className="console-stat__label">Active bookings</span>
          <strong className="console-stat__value">{trip.activeBookings}</strong>
        </div>
        <div className="console-stat">
          <span className="console-stat__icon">
            <Icon name="bolt" />
          </span>
          <span className="console-stat__label">Money kept</span>
          <strong className="console-stat__value">{formatMoney(trip.revenuePaise)}</strong>
        </div>
      </div>

      <section className="console-panel" aria-labelledby="bookings-title">
        <h2 id="bookings-title">Bookings ({bookings.length})</h2>
        {bookings.length === 0 ? (
          <p className="muted">No bookings yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Customer</th>
                  <th>{kind === 'bus' ? 'Seats and passengers' : 'Berths and travellers'}</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.id}
                      {b.pnr && <span className="muted"> · PNR {b.pnr}</span>}
                    </td>
                    <td>{b.customerEmail}</td>
                    <td>
                      <ul className="place-list">
                        {b.places.map((p) => (
                          <li key={p.label}>
                            <strong>{kind === 'bus' ? seatName(p.label) : p.label}</strong>{' '}
                            {p.name ? (
                              <span>
                                {p.name}, {p.age} {GENDER[p.gender] ?? ''}
                              </span>
                            ) : (
                              <span className="muted">details not given</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td>
                      {formatMoney(b.amountPaise)}
                      {b.paid && <span className="muted"> · paid</span>}
                      {b.refund && <span className="muted"> · {b.refund.status === 'refunded' ? 'refunded' : 'refund on its way'}</span>}
                    </td>
                    <td>
                      <span className={`pill pill--${(BOOKING_STATUS[b.status] ?? BOOKING_STATUS.expired).tone}`}>{(BOOKING_STATUS[b.status] ?? { text: b.status }).text}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {trip.status === 'upcoming' && (
        <form className="console-panel danger-zone" onSubmit={cancelTrip}>
          <h2>Cancel this {kind === 'bus' ? 'bus trip' : 'train'}</h2>
          <p className="muted">
            {warn.active} active booking{warn.active === 1 ? '' : 's'} will be cancelled and {place} freed
            {warn.paid > 0 && (
              <>
                ; {warn.paid} paid one{warn.paid === 1 ? ' is' : 's are'} refunded in full ({formatMoney(warn.refundPaise)})
              </>
            )}
            . It can't be undone.
          </p>
          <div className="field">
            <label htmlFor="cancel-reason">Why (customers see this)</label>
            <textarea id="cancel-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The bus broke down" />
          </div>
          <button type="submit" className="button button-danger" disabled={busy}>
            {busy ? 'Cancelling…' : `Cancel the ${kind === 'bus' ? 'trip' : 'train'}`}
          </button>
        </form>
      )}
    </section>
  )
}
