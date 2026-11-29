// Admin → Overview: the console's front page. Real counts (GET /api/admin/overview), refreshed every 15
// seconds: sales, upcoming trips, today's bookings, what needs doing, and quick actions.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getOverview } from '../api/admin.js'
import { Alert } from '../components/Alert.jsx'
import { Icon } from '../components/Icon.jsx'
import { errorMessage } from '../lib/errorMessages.js'

const REFRESH_MS = 15_000

function Stat({ to, icon, label, value, note }) {
  return (
    <Link to={to} className="console-stat">
      <span className="console-stat__icon">
        <Icon name={icon} />
      </span>
      <span className="console-stat__label">{label}</span>
      <strong className="console-stat__value">{value ?? '…'}</strong>
      {note && <span className="console-stat__note">{note}</span>}
    </Link>
  )
}

export function AdminOverviewPage() {
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    const load = () =>
      getOverview().then(
        ({ overview: o }) => {
          if (!active) return
          setOverview(o)
          setError(null)
        },
        (err) => active && setError(errorMessage(err)),
      )
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const o = overview
  const toDo = o
    ? [
        { to: '/admin/refunds', icon: 'refund', count: o.toDo.refunds, one: 'refund waiting to be paid back', many: 'refunds waiting to be paid back' },
        { to: '/admin/support', icon: 'chat', count: o.toDo.support, one: 'support request waiting for an answer', many: 'support requests waiting for an answer' },
        { to: '/admin/restrictions', icon: 'shield', count: o.toDo.restrictions, one: 'new automatic restriction to review', many: 'new automatic restrictions to review' },
      ].filter((t) => t.count > 0)
    : []

  return (
    <section className="console-page">
      <header className="console-page__header">
        <div>
          <h1>Overview</h1>
          <p className="muted">What's happening right now. Refreshed every 15 seconds.</p>
        </div>
        <div className="console-actions">
          <Link to="/admin/events" className="button button-small">
            <Icon name="plus" />
            Create an event
          </Link>
          <Link to="/admin/bus?add=1" className="button button-secondary button-small">
            <Icon name="bus" />
            Add a bus trip
          </Link>
          <Link to="/admin/train?add=1" className="button button-secondary button-small">
            <Icon name="train" />
            Add a train
          </Link>
        </div>
      </header>
      <Alert>{error}</Alert>

      <div className="console-stats">
        <Stat to="/admin/events" icon="ticket" label="Sales open" value={o?.sales.open} note={o && `${o.sales.upcoming} coming up`} />
        <Stat to="/admin/bus" icon="bus" label="Upcoming bus trips" value={o?.trips.bus} note="not departed, not cancelled" />
        <Stat to="/admin/train" icon="train" label="Upcoming trains" value={o?.trips.train} note="not departed, not cancelled" />
        <Stat
          to="/admin/events"
          icon="bolt"
          label="Bookings today"
          value={o?.today.total}
          note={o && `${o.today.orders} event · ${o.today.bus} bus · ${o.today.train} train`}
        />
      </div>

      <section className="console-panel" aria-labelledby="todo-title">
        <h2 id="todo-title">Needs attention</h2>
        {!o ? (
          <p className="muted">Loading…</p>
        ) : toDo.length === 0 ? (
          <p className="console-clear">
            <Icon name="shield" />
            All clear: no refunds waiting, no open requests, no new restrictions.
          </p>
        ) : (
          <ul className="console-todo">
            {toDo.map((t) => (
              <li key={t.to}>
                <Link to={t.to}>
                  <span className="console-todo__count">{t.count}</span>
                  <Icon name={t.icon} />
                  <span>{t.count === 1 ? t.one : t.many}</span>
                  <Icon name="arrow" className="icon console-todo__go" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
