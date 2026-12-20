// Full-screen "Ticket Slide into Wallet" confirmation overlay shown right after a bus, train, or
// event booking is confirmed (paid or free). Rendered into <body> via createPortal so parent
// transforms never clip it. Escape or the buttons close it.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './BookingConfirmedModal.css'

export function BookingConfirmedModal({
  fromCode,
  fromCity,
  toCode,
  toCity,
  pnr,
  date,
  time,
  seat,
  passenger,
  amount,
  eventName,
  ticketNumbers,
  pill,
  pool,
  mode = 'train',
  contacts,
  onViewTicket,
  onDone,
}) {
  const [stage, setStage] = useState('card-in') // 'card-in' | 'gliding' | 'pocketed'
  const isEvent = mode === 'event'
  const modeLabel = isEvent
    ? (pill ?? (pool === 'lottery' ? 'Lucky Draw' : 'Event Ticket'))
    : mode === 'bus'
      ? 'Express Bus'
      : 'Express Train'

  useEffect(() => {
    const glideTimer = setTimeout(() => setStage('gliding'), 1050)
    const pocketTimer = setTimeout(() => setStage('pocketed'), 1750)
    return () => {
      clearTimeout(glideTimer)
      clearTimeout(pocketTimer)
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onDone?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDone])

  return createPortal(
    <div className="bsw-overlay" role="dialog" aria-modal="true" aria-label="Booking Confirmed">
      <div className="bsw-stage">
        <div className="bsw-status-header">
          <div className="bsw-check-badge">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                className="bsw-check-path"
                d="M5 13l4 4L19 7"
                stroke="var(--mint-400)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="bsw-title">Booking Confirmed!</h2>
          <p className="bsw-subtitle" style={{ overflowWrap: 'anywhere' }}>{contacts || 'Pass tucked into your trips wallet'}</p>
        </div>

        <div className={`bsw-ticket-track ${stage === 'gliding' ? 'is-gliding' : stage === 'pocketed' ? 'is-pocketed' : ''}`}>
          <div className="bsw-ticket">
            <div className="bsw-ticket-top">
              <span className="bsw-mode-pill">{modeLabel}</span>
              <span className="bsw-pnr">{pnr}</span>
            </div>

            {isEvent ? (
              <div className="bsw-event-body">
                <div className="bsw-event-name">{eventName}</div>
                <div className="bsw-event-tickets">
                  <span className="bsw-event-tickets-label">Tickets</span>
                  <span className="bsw-event-tickets-val">{ticketNumbers}</span>
                </div>
              </div>
            ) : (
              <div className="bsw-route-row">
                <div className="bsw-route-end">
                  <div className="bsw-station-code">{fromCode}</div>
                  <div className="bsw-station-name">{fromCity}</div>
                </div>

                <div className="bsw-route-line" aria-hidden="true">
                  <span className="bsw-route-dash" />
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="bsw-route-dash" />
                </div>

                <div className="bsw-route-end bsw-route-end--right">
                  <div className="bsw-station-code">{toCode}</div>
                  <div className="bsw-station-name">{toCity}</div>
                </div>
              </div>
            )}

            <div className="bsw-perforation" aria-hidden="true">
              <span className="bsw-notch bsw-notch-l" />
              <span className="bsw-perf-line" />
              <span className="bsw-notch bsw-notch-r" />
            </div>

            <div className="bsw-meta-grid">
              <div>
                <span className="bsw-meta-label">{isEvent ? 'Booked' : 'Departure'}</span>
                <span className="bsw-meta-val">{isEvent ? date : `${date} · ${time}`}</span>
              </div>
              <div>
                <span className="bsw-meta-label">{isEvent ? 'Tickets' : mode === 'bus' ? 'Seat' : 'Berth'}</span>
                <span className="bsw-meta-val">{seat}</span>
              </div>
              <div className="bsw-meta-paid">
                <span className="bsw-meta-label">Paid</span>
                <span className="bsw-meta-val">{amount}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bsw-wallet-wrap">
          <div className={`bsw-wallet-pocket ${stage === 'pocketed' ? 'is-pocketed' : ''}`}>
            <svg className="bsw-wallet-lip" viewBox="0 0 360 18" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0,0 Q180,16 360,0 L360,18 L0,18 Z" fill="var(--surface-muted)" />
              <path d="M0,1 Q180,17 360,1" fill="none" stroke="var(--mint-400)" strokeWidth="2" />
            </svg>
            <div className="bsw-wallet-row">
              <div className="bsw-wallet-left">
                <div className="bsw-wallet-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                    <path d="M16 12h.01" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="bsw-wallet-text">
                  <p className="bsw-wallet-title">My Trips Wallet</p>
                  <p className="bsw-wallet-sub">{passenger} · Ready offline</p>
                </div>
              </div>

              <span className={`bsw-saved-pill ${stage === 'pocketed' ? 'is-visible' : ''}`}>Saved ✓</span>
            </div>
          </div>

          <div className={`bsw-actions ${stage === 'pocketed' ? 'is-visible' : ''}`}>
            <button type="button" className="bsw-btn bsw-btn-secondary" onClick={onDone}>
              Done
            </button>
            <button type="button" className="bsw-btn bsw-btn-primary" onClick={onViewTicket}>
              View E-Ticket
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
