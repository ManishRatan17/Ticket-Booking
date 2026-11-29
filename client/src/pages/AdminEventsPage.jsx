// Admin → Manage events: every event with live numbers (click one to see or edit it), and creating events.
import { useEffect, useState } from 'react'
import { createEvent, listAdminEvents, withFreshRole } from '../api/admin.js'
import { AdminEventsTable } from '../components/AdminEventsTable.jsx'
import { Alert } from '../components/Alert.jsx'
import { FormField } from '../components/FormField.jsx'
import { errorMessage, fieldErrors } from '../lib/errorMessages.js'
import { fareHint, maxFareRupees } from '../lib/fareLimits.js'

const EMPTY_FORM = { name: '', totalTickets: '100', price: '499', admissionPerSecond: '', lobbyMinutes: '15', lotteryPercent: '0', lotteryDrawMinutes: '30', lotteryPerWinner: '2', saleStartsAt: '' }

export function AdminEventsPage() {
  const [events, setEvents] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // First load, then live numbers every 5 seconds while the page is open.
  useEffect(() => {
    let active = true
    const refresh = () =>
      withFreshRole(listAdminEvents).then(
        (result) => active && setEvents(result.events),
        (err) => active && setError(errorMessage(err)),
      )
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const update = (name) => (e) => setForm({ ...form, [name]: e.target.value })

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setError(null)
    setNotice(null)
    try {
      const { event } = await withFreshRole(() =>
        createEvent({
          name: form.name,
          totalTickets: Number(form.totalTickets),
          // Rupees typed by a person → whole paise for the server (₹499.50 → 49950). Never send decimals.
          pricePaise: Math.round(Number(form.price) * 100),
          // Empty = no waiting room; a number = let that many people in per second.
          admissionPerSecond: form.admissionPerSecond ? Number(form.admissionPerSecond) : null,
          // The waiting room opens this many minutes before the sale (only matters with a waiting room).
          lobbyMinutes: Number(form.lobbyMinutes) || 15,
          // The lucky draw (needs a waiting room): % of tickets given away by a random draw.
          lotteryPercent: form.admissionPerSecond ? Number(form.lotteryPercent) || 0 : 0,
          lotteryDrawMinutes: Number(form.lotteryDrawMinutes) || 30,
          lotteryPerWinner: Number(form.lotteryPerWinner) || 2,
          // <input type="datetime-local"> gives LOCAL time without a zone ("2026-12-01T18:00").
          // new Date() reads it as local time; toISOString() sends it in UTC — unambiguous.
          // Empty = "on sale right now".
          saleStartsAt: form.saleStartsAt ? new Date(form.saleStartsAt).toISOString() : new Date().toISOString(),
        }),
      )
      setNotice(`Created "${event.name}" with ${event.totalTickets} tickets.`)
      setEvents((await listAdminEvents()).events)
      setForm(EMPTY_FORM)
    } catch (err) {
      setErrors(fieldErrors(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>Manage events</h1>
      <Alert>{error}</Alert>
      <Alert kind="success">{notice}</Alert>

      {events === null && !error && <p className="muted">Loading…</p>}
      {events && <AdminEventsTable events={events} />}
      <p className="muted">Live: refreshed every 5 seconds. Click an event to see it or edit it.</p>

      <details className="panel">
        <summary>
          <strong>Create an event</strong>
        </summary>
      <form onSubmit={handleSubmit} noValidate>
        <FormField id="name" label="Name" value={form.name} onChange={update('name')} error={errors.name} />
        <FormField
          id="totalTickets"
          label="Total tickets"
          type="number"
          min="1"
          max="100000"
          value={form.totalTickets}
          onChange={update('totalTickets')}
          error={errors.totalTickets}
        />
        <FormField
          id="price"
          label="Price per ticket (₹)"
          type="number"
          min="0"
          max={maxFareRupees('event')}
          step="0.01"
          hint={fareHint('event')}
          value={form.price}
          onChange={update('price')}
          error={errors.pricePaise}
        />
        <FormField
          id="admissionPerSecond"
          label="Waiting room: people let in per second (empty = no waiting room)"
          type="number"
          min="1"
          value={form.admissionPerSecond}
          onChange={update('admissionPerSecond')}
          error={errors.admissionPerSecond}
        />
        {form.admissionPerSecond && (
          <FormField
            id="lobbyMinutes"
            label="Waiting room opens this many minutes before the sale"
            type="number"
            min="1"
            max="1440"
            value={form.lobbyMinutes}
            onChange={update('lobbyMinutes')}
            error={errors.lobbyMinutes}
          />
        )}
        {form.admissionPerSecond && (
          <FormField
            id="lotteryPercent"
            label="Lucky draw: % of tickets given away by a random draw among the waiting room (0 = none, max 50)"
            type="number"
            min="0"
            max="50"
            value={form.lotteryPercent}
            onChange={update('lotteryPercent')}
            error={errors.lotteryPercent}
          />
        )}
        {form.admissionPerSecond && Number(form.lotteryPercent) > 0 && (
          <>
            <FormField
              id="lotteryDrawMinutes"
              label="Lucky draw happens this many minutes after the sale opens"
              type="number"
              min="1"
              max="1440"
              value={form.lotteryDrawMinutes}
              onChange={update('lotteryDrawMinutes')}
              error={errors.lotteryDrawMinutes}
            />
            <FormField
              id="lotteryPerWinner"
              label="Tickets each winner may buy (1–4)"
              type="number"
              min="1"
              max="4"
              value={form.lotteryPerWinner}
              onChange={update('lotteryPerWinner')}
              error={errors.lotteryPerWinner}
            />
          </>
        )}
        <FormField
          id="saleStartsAt"
          label="Sale starts (empty = now)"
          type="datetime-local"
          value={form.saleStartsAt}
          onChange={update('saleStartsAt')}
          error={errors.saleStartsAt}
        />
        <button type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create event'}
        </button>
      </form>
      </details>
    </section>
  )
}
