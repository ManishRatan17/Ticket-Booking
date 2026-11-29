// The home page, in the approved "Premium travel" design (design/premium-travel-preview.html): a navy
// hero with a word ticker, a search panel floating over it, the four booking categories (each opens
// with its own full-screen animation), the events on sale, and why booking here is safe.
// Every number on it is real (lib/home.js): nothing invented.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listEvents } from '../api/events.js'
import { bookingApi } from '../api/bookings.js'
import { useAuth } from '../auth/useAuth.js'
import { CategoryTransition } from '../components/transitions/CategoryTransition.jsx'
import { useCategoryTransition } from '../hooks/useCategoryTransition.js'
import { CATEGORIES } from '../lib/categories.js'
import { clockOffset } from '../lib/serverClock.js'
import { liveSalesText, upcomingTrips } from '../lib/home.js'
import { EventCard } from '../components/EventCard.jsx'
import { Icon } from '../components/Icon.jsx'
import { TripSearchForm } from '../components/booking/TripSearchForm.jsx'

const TICKER = ['Trains.', 'Buses.', 'Movies.', 'Flights.']

// The floating e-ticket beside the headline (laptops): an illustration of what you get, not a booking.
function HeroTicket() {
  return (
    <div className="hero-ticket" aria-hidden="true">
      <div className="hero-ticket__card">
        <div className="hero-ticket__top">
          <span>Deccan Queen · 12123</span>
          <span>Confirmed</span>
        </div>
        <div className="hero-ticket__route">
          <div>
            <b>BCT</b>
            <small>Mumbai · 17:10</small>
          </div>
          <div className="hero-ticket__line">
            <Icon name="train" />
          </div>
          <div className="hero-ticket__to">
            <b>PUNE</b>
            <small>Pune · 20:25</small>
          </div>
        </div>
        <div className="hero-ticket__facts">
          <div>
            <small>Date</small>
            <b>Fri, 4 Dec</b>
          </div>
          <div>
            <small>Coach</small>
            <b>C2</b>
          </div>
          <div>
            <small>Seats</small>
            <b>41, 42</b>
          </div>
        </div>
        <div className="hero-ticket__tear" />
        <div className="hero-ticket__code">
          <div className="hero-ticket__barcode" />
          <span>PNR 4821 907 316</span>
        </div>
      </div>
      <div className="hero-ticket__toast">
        <i>✓</i>
        <div>
          Seats 41 &amp; 42 confirmed
          <small>Paid with UPI · just now</small>
        </div>
      </div>
    </div>
  )
}

export function HomePage() {
  const { status, user } = useAuth()
  const navigate = useNavigate()
  const transition = useCategoryTransition()
  const [events, setEvents] = useState(null) // { list, offset }
  const [routes, setRoutes] = useState({}) // { train: [...], bus: [...] }
  const [tab, setTab] = useState('train')

  useEffect(() => {
    let active = true
    listEvents().then(
      ({ events: list, serverTime }) => active && setEvents({ list, offset: clockOffset(serverTime) }),
      () => active && setEvents({ list: [], offset: 0 }),
    )
    for (const kind of ['train', 'bus']) {
      bookingApi(kind)
        .routes()
        .then(
          ({ routes: list }) => active && setRoutes((r) => ({ ...r, [kind]: list })),
          () => active && setRoutes((r) => ({ ...r, [kind]: [] })),
        )
    }
    return () => {
      active = false
    }
  }, [])

  const tabCategory = CATEGORIES.find((c) => c.key === tab)
  const search = ({ from, to, date, classCode }) => {
    const params = new URLSearchParams({ from, to, date })
    if (classCode) params.set('class', classCode)
    navigate(`/book/${tab}?${params}`)
  }

  return (
    <div className="home">
      <section className="home-hero">
        <svg className="home-hero__routes" viewBox="0 0 1200 420" preserveAspectRatio="none" aria-hidden="true">
          <path d="M -40 330 C 260 120, 620 360, 1240 90" />
          <path d="M -40 380 C 300 260, 700 420, 1240 240" />
          <g className="home-hero__plane">
            <path d="M0 -5 L14 0 L0 5 L3 0 Z" transform="translate(-7 0)" />
          </g>
        </svg>
        <div className="container home-hero__grid">
          <div className="home-hero__content">
            <span className="live-pill">
              <span className="live-pill__dot" />
              {liveSalesText(events?.list)}
            </span>
            <h1>
              Your next trip, booked in seconds.{' '}
              <span className="ticker" aria-label="Trains, buses, movies and flights">
                <span className="ticker__track" aria-hidden="true">
                  {[...TICKER, TICKER[0]].map((word, i) => (
                    <span key={i}>{word}</span>
                  ))}
                </span>
              </span>
            </h1>
            <p className="home-hero__lead">One account for trains, buses, movies and flights, with fair queues and instant e-tickets, even when everyone clicks at once.</p>
            {status === 'signed-out' ? (
              <p className="home-hero__actions">
                <Link to="/login" className="button">
                  Log in to book
                </Link>
                <Link to="/register" className="button button-secondary">
                  Create an account
                </Link>
              </p>
            ) : (
              <dl className="home-hero__facts">
                <div>
                  <dt>10 min</dt>
                  <dd>your seats are held while you pay</dd>
                </div>
                <div>
                  <dt>0</dt>
                  <dd>double bookings, by design</dd>
                </div>
                <div>
                  <dt>1 queue</dt>
                  <dd>fair for everyone, no bots</dd>
                </div>
              </dl>
            )}
          </div>
          <HeroTicket />
        </div>
      </section>

      <div className="container">
        <div className="home-search">
          <div className="home-search__tabs" role="tablist" aria-label="What are you booking?">
            {CATEGORIES.map((c) => (
              <button key={c.key} type="button" role="tab" aria-selected={tab === c.key} className={`home-search__tab${tab === c.key ? ' is-active' : ''}`} onClick={() => setTab(c.key)}>
                <Icon name={c.icon} />
                {c.plural}
                {!c.available && <span className="home-search__soon">Soon</span>}
              </button>
            ))}
          </div>
          {tabCategory.available ? (
            <TripSearchForm key={tab} variant="panel" routes={routes[tab] ?? []} withClass={tab === 'train'} onSearch={search} />
          ) : (
            <div className="home-search__soon-panel">
              <p>
                <strong>{tabCategory.plural} are coming soon.</strong> We're building it; trains and buses are ready to book today.
              </p>
              <button type="button" className="button button-secondary" onClick={() => transition.start(tabCategory)} disabled={transition.active !== null}>
                Take a peek
              </button>
            </div>
          )}
        </div>

        <section className="home-block">
          <div className="section-head">
            <div>
              <h2>What would you like to book?</h2>
              <p>Pick a category to see what's available.</p>
            </div>
          </div>
          <div className="category-grid">
            {CATEGORIES.map((c) => {
              const count = c.available ? upcomingTrips(routes[c.key]) : null
              return (
                <button key={c.key} type="button" className={`category-card category--${c.key}`} onClick={() => transition.start(c)} disabled={transition.active !== null}>
                  <span className="category-card__icon">
                    <Icon name={c.icon} />
                  </span>
                  <span className="category-card__label">{c.plural}</span>
                  <span className="category-card__tagline">{c.tagline}</span>
                  <span className="category-card__meta">
                    {!c.available ? (
                      <span className="chip chip--soon">Coming soon</span>
                    ) : count === null ? (
                      <span className="chip chip--loading">Checking…</span>
                    ) : (
                      <span className={`chip${count === 0 ? ' chip--soon' : ''}`}>
                        {count === 0 ? 'No trips yet' : `● ${count} ${count === 1 ? 'trip' : 'trips'}`}
                        {count > 0 && <span className="wide"> coming up</span>}
                      </span>
                    )}
                  </span>
                  <span className="category-card__cta">
                    {c.available ? `Explore ${c.plural.toLowerCase()}` : 'Take a peek'} <Icon name="arrow" />
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="home-block">
          <div className="section-head">
            <div>
              <h2>On sale now</h2>
              <p>Flash sales open at a set time. Fair queue, no bots.</p>
            </div>
            <Link to="/events" className="link-more">
              All events <Icon name="arrow" />
            </Link>
          </div>
          {events === null ? (
            <div className="event-grid" aria-label="Loading events">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton event-card--skeleton" />
              ))}
            </div>
          ) : events.list.length > 0 ? (
            <ul className="event-grid">
              {events.list.slice(0, 6).map((event) => (
                <EventCard key={event.id} event={event} offset={events.offset} />
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <p>No events on sale yet.</p>
              {user?.role === 'admin' ? (
                <p>
                  Create one in <Link to="/admin/events">Manage events</Link>.
                </p>
              ) : (
                <p className="muted">New sales appear here the moment they're announced.</p>
              )}
            </div>
          )}
        </section>

        <section className="home-block">
          <div className="trust">
            <div className="trust__item">
              <span className="trust__icon">
                <Icon name="queue" />
              </span>
              <div>
                <h3>A fair queue</h3>
                <p>Everyone who arrives on time gets the same chance. No bots, no refresh races.</p>
              </div>
            </div>
            <div className="trust__item">
              <span className="trust__icon">
                <Icon name="shield" />
              </span>
              <div>
                <h3>Secure payments</h3>
                <p>UPI, cards and net banking through Razorpay. Refunds go back automatically.</p>
              </div>
            </div>
            <div className="trust__item">
              <span className="trust__icon">
                <Icon name="bolt" />
              </span>
              <div>
                <h3>Instant e-tickets</h3>
                <p>Your ticket and PNR the moment you pay, in your inbox and in My bookings.</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {transition.active && (
        <CategoryTransition
          category={transition.active.category}
          phase={transition.active.phase}
          error={transition.active.error}
          onRetry={transition.retry}
          onCancel={transition.cancel}
          onPassEnd={transition.passEnded}
        />
      )}
    </div>
  )
}
