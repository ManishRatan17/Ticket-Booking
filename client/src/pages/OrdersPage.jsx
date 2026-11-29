// /orders "My bookings": bus, train and event bookings in one place, as cards in three tabs (Upcoming ·
// Past · Cancelled; lib/myBookings.js). The tab is kept in the address (?tab=past), so Back works.
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listOrders } from '../api/orders.js'
import { bookingApi } from '../api/bookings.js'
import { Alert } from '../components/Alert.jsx'
import { Icon } from '../components/Icon.jsx'
import { errorMessage } from '../lib/errorMessages.js'
import { formatMoney } from '../lib/format.js'
import { groupBookings, TABS } from '../lib/myBookings.js'

const KIND = {
  bus: { label: 'Bus', icon: 'bus' },
  train: { label: 'Train', icon: 'train' },
  event: { label: 'Event', icon: 'ticket' },
}
const TRIP_WHEN = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
const BOOKED_ON = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })

const EMPTY = {
  upcoming: 'Nothing coming up yet.',
  past: 'No past trips yet.',
  cancelled: 'Nothing cancelled. Good.',
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'upcoming'
  const [data, setData] = useState(null) // { bus, train, orders }
  const [errors, setErrors] = useState([])

  useEffect(() => {
    let active = true
    // three lists at once; one that fails doesn't hide the others
    Promise.allSettled([bookingApi('bus').list(), bookingApi('train').list(), listOrders()]).then(([bus, train, orders]) => {
      if (!active) return
      setData({
        bus: bus.status === 'fulfilled' ? bus.value.bookings : [],
        train: train.status === 'fulfilled' ? train.value.bookings : [],
        orders: orders.status === 'fulfilled' ? orders.value.orders : [],
      })
      setErrors([bus, train, orders].filter((r) => r.status === 'rejected').map((r) => errorMessage(r.reason)))
    })
    return () => {
      active = false
    }
  }, [])

  const groups = data ? groupBookings(data) : null
  const items = groups?.[tab] ?? []

  return (
    <section className="my-bookings">
      <header className="page-header">
        <div>
          <h1>My bookings</h1>
          <p>Your trips and tickets, all in one place.</p>
        </div>
      </header>

      <div className="tab-bar" role="tablist" aria-label="Which bookings">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`tab-bar__tab${tab === t.key ? ' is-active' : ''}`}
            onClick={() => setParams(t.key === 'upcoming' ? {} : { tab: t.key })}
          >
            {t.label}
            {groups?.[t.key].length > 0 && <span className="tab-bar__count">{groups[t.key].length}</span>}
          </button>
        ))}
      </div>

      {errors.map((e) => (
        <Alert key={e}>{e}</Alert>
      ))}

      {!groups ? (
        <div className="booking-cards" aria-label="Loading your bookings">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton booking-card--skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>{EMPTY[tab]}</p>
          {tab !== 'cancelled' && (
            <p className="muted">
              <Link to="/">Book a train or a bus</Link> or <Link to="/events">find an event</Link>.
            </p>
          )}
        </div>
      ) : (
        <ul className="booking-cards">
          {items.map((item) => (
            <li key={item.key} className={`booking-card category--${item.kind}`}>
              <span className="booking-card__icon">
                <Icon name={KIND[item.kind].icon} />
              </span>
              <div className="booking-card__main">
                <p className="booking-card__kicker">
                  {KIND[item.kind].label}
                  {item.subtitle && ` · ${item.subtitle}`}
                </p>
                <h2 className="booking-card__title">
                  <Link to={item.to}>{item.title}</Link>
                </h2>
                <p className="booking-card__meta">
                  {item.kind === 'event' ? `Booked ${BOOKED_ON.format(new Date(item.when))}` : TRIP_WHEN.format(new Date(item.when))} · {item.detail}
                </p>
                {item.refund && <p className="booking-card__refund">{item.refund}</p>}
              </div>
              <div className="booking-card__side">
                <span className={`pill pill--${item.status.tone}`}>{item.status.text}</span>
                <strong className="booking-card__price">{formatMoney(item.amountPaise)}</strong>
                <Link to={item.action.to} className={`button button-small${item.action.label === 'View ticket' || item.action.label === 'View event' ? ' button-secondary' : ''}`}>
                  {item.action.label}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
