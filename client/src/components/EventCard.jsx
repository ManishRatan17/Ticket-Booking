// One event as a card (design/premium-travel-preview.html): a picture header with the sale date and its
// status, the name, how full it is, the price. The whole card is one link (the title's link is
// stretched over it). Used by the home page and the events page.
import { Link } from 'react-router-dom'
import { formatMoney } from '../lib/format.js'
import { formatCountdown, secondsUntil } from '../lib/serverClock.js'
import { eventStatus } from '../lib/eventStatus.js'
import { eventArt, soldPercent } from '../lib/home.js'

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })
const DAY = new Intl.DateTimeFormat('en-IN', { day: '2-digit', timeZone: 'Asia/Kolkata' })

export function EventCard({ event, offset = 0 }) {
  const status = eventStatus(event)
  const sold = soldPercent(event)
  const saleDate = new Date(event.saleStartsAt)
  const upcoming = !event.onSale && !event.cancelledAt
  return (
    <li className={`event-card event-card--art-${eventArt(event.id)}`}>
      <div className="event-card__art">
        <span className="event-card__date" title={`Sale ${upcoming ? 'opens' : 'opened'} ${saleDate.toDateString()}`}>
          <small>{MONTH.format(saleDate)}</small>
          <b>{DAY.format(saleDate)}</b>
        </span>
        <span className={`event-card__status event-card__status--${status.tone}`}>{status.text}</span>
      </div>
      <div className="event-card__body">
        <h2 className="event-card__name">
          <Link to={`/events/${event.id}`} className="event-card__link">
            {event.name}
          </Link>
        </h2>
        <div className="availability" aria-hidden="true">
          <span style={{ width: `${upcoming ? 0 : sold}%` }} />
        </div>
        <p className="event-card__note">
          {event.cancelledAt ? (
            <span>Cancelled: paid tickets are refunded</span>
          ) : upcoming ? (
            <>
              <span>Sale opens in {formatCountdown(secondsUntil(event.saleStartsAt, offset))}</span>
              <span>{event.totalTickets} tickets</span>
            </>
          ) : (
            <>
              <span>{sold}% sold</span>
              <span>{event.available} left</span>
            </>
          )}
        </p>
        <div className="event-card__foot">
          <span className="event-card__price">
            {formatMoney(event.pricePaise)} <small>/ ticket</small>
          </span>
          <span className="button button-secondary button-small event-card__go" aria-hidden="true">
            {upcoming ? 'View' : event.onSale && event.available > 0 && !event.cancelledAt ? 'Book now' : 'Details'}
          </span>
        </div>
      </div>
    </li>
  )
}
