// /checkout/:id — pay for an order (Razorpay when the server has it, else the fake provider), then
// see the result.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getOrder } from '../api/orders.js'
import { startFakePayment, startRazorpayPayment, verifyRazorpayPayment } from '../api/payments.js'
import { getPublicConfig } from '../api/config.js'
import { openRazorpayCheckout } from '../lib/razorpayCheckout.js'
import { useAuth } from '../auth/useAuth.js'
import { Alert } from '../components/Alert.jsx'
import { BookingConfirmedModal } from '../components/booking/BookingConfirmedModal.jsx'
import { useCountdown } from '../hooks/useCountdown.js'
import { didTransitionToPaid, toEventConfirmedProps } from '../lib/bookingConfirmed.js'
import { errorMessage } from '../lib/errorMessages.js'
import { formatMoney } from '../lib/format.js'
import { clockOffset, formatCountdown } from '../lib/serverClock.js'

const FAILURE_TEXT = {
  payment_failed: 'The payment failed. Your tickets went back on sale.',
  amount_mismatch: 'The amount paid did not match the order. The payment will be refunded.',
  sold_out_after_expiry:
    'Your payment arrived after your hold expired, and the tickets were sold out by then. The payment will be refunded.',
  purchase_limit: 'This payment would take you over the per-person ticket limit. The payment will be refunded.',
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function CheckoutPage() {
  const { id } = useParams()
  return <CheckoutView key={id} id={id} />
}

function CheckoutView({ id }) {
  const navigate = useNavigate()
  const [page, setPage] = useState(null) // { order, offset }
  const [error, setError] = useState(null)
  const [paying, setPaying] = useState(false)
  const [showConfirmed, setShowConfirmed] = useState(false)
  const [provider, setProvider] = useState(null) // 'razorpay' | 'fake' (from the server)
  const { user } = useAuth()
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let active = true
    getPublicConfig().then(
      (config) => active && setProvider(config.payments?.provider ?? 'fake'),
      () => active && setProvider('fake'),
    )
    return () => {
      active = false
    }
  }, [])

  const reload = useCallback(async () => {
    try {
      const { order, serverTime } = await getOrder(id)
      if (!mountedRef.current) return null
      setPage({ order, offset: clockOffset(serverTime) })
      return order
    } catch (err) {
      if (!mountedRef.current) return null
      setError(errorMessage(err))
      return null
    }
  }, [id])

  useEffect(() => {
    let active = true
    getOrder(id).then(
      ({ order, serverTime }) => active && setPage({ order, offset: clockOffset(serverTime) }),
      (err) => active && setError(errorMessage(err)),
    )
    return () => {
      active = false
    }
  }, [id])

  const order = page?.order
  // When the deadline passes, ask the server: it marks the order expired and frees the tickets.
  const secondsLeft = useCountdown(order?.status === 'pending' ? order.expiresAt : null, page?.offset ?? 0, reload)

  // The result is decided on the SERVER (signature check or webhook): ask it until the order isn't pending.
  async function waitForResult(prevStatus) {
    for (let attempt = 0; attempt < 30; attempt++) {
      if (!mountedRef.current) return
      const latest = await reload()
      if (!mountedRef.current) return
      if (!latest || latest.status !== 'pending') {
        if (didTransitionToPaid(prevStatus, latest)) setShowConfirmed(true)
        return
      }
      await sleep(500)
    }
  }

  async function payWithRazorpay() {
    const prevStatus = order?.status
    setPaying(true)
    setError(null)
    try {
      const details = await startRazorpayPayment(id)
      if (!mountedRef.current) return
      const answer = await openRazorpayCheckout(details, {
        email: user?.email,
        onAttemptFailed: (reason) => {
          if (mountedRef.current) {
            setError(`That payment attempt failed${reason ? `: ${reason}` : ''}. You can try again.`)
          }
        },
      })
      if (!mountedRef.current || !answer) return // window closed without paying: nothing changed, the order is still pending
      setError(null)
      await verifyRazorpayPayment(id, answer)
      if (!mountedRef.current) return
      await waitForResult(prevStatus)
    } catch (err) {
      if (mountedRef.current) setError(errorMessage(err))
    } finally {
      if (mountedRef.current) setPaying(false)
    }
  }

  async function pay(outcome) {
    const prevStatus = order?.status
    setPaying(true)
    setError(null)
    try {
      await startFakePayment(id, outcome)
      // The provider tells our SERVER (by webhook), not this page. So ask the server, a few
      // times, until the order is no longer pending (polling; Phase 4 brings live updates).
      for (let attempt = 0; attempt < 30; attempt++) {
        await sleep(500)
        if (!mountedRef.current) return
        const latest = await reload()
        if (!mountedRef.current) return
        if (!latest || latest.status !== 'pending') {
          if (didTransitionToPaid(prevStatus, latest)) setShowConfirmed(true)
          break
        }
      }
    } catch (err) {
      if (mountedRef.current) setError(errorMessage(err))
    } finally {
      if (mountedRef.current) setPaying(false)
    }
  }

  if (!order) {
    return (
      <section>
        <Alert>{error}</Alert>
        {!error && <p className="muted">Loading…</p>}
      </section>
    )
  }

  return (
    <section className="checkout-page">
      <h1>Checkout</h1>
      <Alert>{error}</Alert>
      <p>
        <Link to={`/events/${order.eventId}`}>{order.eventName}</Link> — {order.quantity} ticket
        {order.quantity > 1 ? 's' : ''}
      </p>
      <p>
        Total: <strong>{formatMoney(order.amountPaise)}</strong>
      </p>

      {order.status === 'pending' && (
        <>
          <p>
            Pay within <strong>{formatCountdown(secondsLeft)}</strong> or the tickets go back on sale.
          </p>
          {paying ? (
            <p>Waiting for the payment provider to confirm…</p>
          ) : provider === 'razorpay' ? (
            <>
              <p>
                <button type="button" onClick={payWithRazorpay}>
                  Pay {formatMoney(order.amountPaise)} with Razorpay
                </button>
              </p>
              <p className="muted">
                Razorpay <strong>test mode</strong>: no real money moves. Easiest: UPI <code>success@razorpay</code>. Or an
                Indian test card: <code>4100 2800 0000 1007</code>, any future date, any CVV, and an OTP of 4–10 digits.
                (International cards are refused unless your Razorpay account enables them.)
              </p>
            </>
          ) : provider === null ? (
            <p className="muted">Loading payment options…</p>
          ) : (
            <p>
              <button type="button" onClick={() => pay('success')}>
                Pay {formatMoney(order.amountPaise)}
              </button>{' '}
              <button type="button" onClick={() => pay('failure')}>
                Simulate a failed payment
              </button>
            </p>
          )}
          {provider === 'fake' && <p className="muted">This is a fake payment provider for development — no real money moves.</p>}
        </>
      )}

      {order.status === 'paid' && (
        <Alert kind="success">
          Paid! Your ticket number{order.ticketNumbers.length > 1 ? 's' : ''}: {order.ticketNumbers.join(', ')}.{' '}
          <Link to="/orders">See all your orders</Link>
        </Alert>
      )}
      {order.status === 'failed' && <Alert>{FAILURE_TEXT[order.failureReason] ?? 'The payment did not go through.'}</Alert>}
      {order.status === 'expired' && <Alert>This order expired before it was paid. The tickets went back on sale.</Alert>}

      {showConfirmed && order.status === 'paid' && (
        <BookingConfirmedModal
          {...toEventConfirmedProps(order, user?.email)}
          onDone={() => {
            setShowConfirmed(false)
            navigate('/orders')
          }}
          onViewTicket={() => setShowConfirmed(false)}
        />
      )}
    </section>
  )
}
