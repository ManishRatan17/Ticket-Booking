// One row of details per seat / traveller, and booking contact details. Checked here first (like the server,
// which checks again); the server's own errors are shown too.
import { useState } from 'react'
import { normalizePhone, passengerErrors } from '../../lib/booking.js'
import { fillNextRow, GENDER_SHORT, notYetUsed } from '../../lib/savedTravellers.js'

// slots: [{ key, label }] e.g. bus seats "Seat 2C", train travellers "Traveller 1 (berth B1-3)"
// saved: my saved travellers ([{ id, name, age, gender }]): a tap fills the next empty row. onSubmit gets
// { passengers, contactEmail, contactPhone, remember } (remember: keep these travellers for next time).
export function PassengerForm({ slots, initialEmail, initial = [], initialPhone = '', saved = [], busy = false, submitLabel, onSubmit }) {
  const [rows, setRows] = useState(() => slots.map((_, i) => ({ name: '', age: '', gender: '', ...(initial[i] ?? {}) })))
  const [email, setEmail] = useState(initialEmail ?? '')
  const [phone, setPhone] = useState(initialPhone ?? '')
  const [errors, setErrors] = useState({})
  const [remember, setRemember] = useState(true)
  const offer = notYetUsed(saved, rows)

  const set = (i, name) => (e) => setRows(rows.map((r, j) => (j === i ? { ...r, [name]: e.target.value } : r)))

  function submit(e) {
    e.preventDefault()
    const found = passengerErrors(rows)
    const contactEmail = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) || !e.currentTarget.elements.bookingEmail.validity.valid) {
      found.email = 'Enter a valid email address for the ticket recipient.'
    }
    const contactPhone = normalizePhone(phone)
    if (!contactPhone) found.phone = 'Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.'
    setErrors(found)
    if (Object.keys(found).length) return
    onSubmit({
      passengers: rows.map((r) => ({ name: r.name.trim(), age: Number(r.age), gender: r.gender })),
      contactEmail,
      contactPhone,
      remember,
    })
  }

  return (
    <form className="passenger-form" onSubmit={submit} noValidate>
      {offer.length > 0 && (
        <div className="saved-travellers">
          <p className="saved-travellers__title">Fill from saved travellers</p>
          <div className="saved-travellers__chips">
            {offer.map((t) => (
              <button key={t.id} type="button" className="saved-chip" onClick={() => setRows(fillNextRow(rows, t))}>
                <span className="saved-chip__name">{t.name}</span>
                <span className="saved-chip__meta">
                  {t.age} · {GENDER_SHORT[t.gender]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {slots.map((slot, i) => (
        <fieldset key={slot.key} className="passenger">
          <legend>{slot.label}</legend>
          <div className="passenger__fields">
            <div className="field passenger__name">
              <label htmlFor={`p${i}-name`}>Full name</label>
              <input id={`p${i}-name`} value={rows[i].name} onChange={set(i, 'name')} aria-invalid={errors[`${i}.name`] ? 'true' : undefined} />
              {errors[`${i}.name`] && <p className="field-error">{errors[`${i}.name`]}</p>}
            </div>
            <div className="field passenger__age">
              <label htmlFor={`p${i}-age`}>Age</label>
              <input id={`p${i}-age`} type="number" min="1" max="120" value={rows[i].age} onChange={set(i, 'age')} aria-invalid={errors[`${i}.age`] ? 'true' : undefined} />
              {errors[`${i}.age`] && <p className="field-error">{errors[`${i}.age`]}</p>}
            </div>
            <div className="field passenger__gender">
              <label htmlFor={`p${i}-gender`}>Gender</label>
              <select id={`p${i}-gender`} value={rows[i].gender} onChange={set(i, 'gender')} aria-invalid={errors[`${i}.gender`] ? 'true' : undefined}>
                <option value="">Choose…</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
              {errors[`${i}.gender`] && <p className="field-error">{errors[`${i}.gender`]}</p>}
            </div>
          </div>
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="bookingEmail">Ticket recipient email (required)</label>
        <input
          id="bookingEmail"
          name="bookingEmail"
          type="email"
          autoComplete="off"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? 'emailError' : 'emailHint'}
        />
        <small id="emailHint">Booking for someone else? Enter their email to send them the ticket.</small>
        {errors.email && <p id="emailError" className="field-error">{errors.email}</p>}
      </div>
      <div className="field">
        <label htmlFor="contactPhone">Mobile number (required)</label>
        <input id="contactPhone" type="tel" autoComplete="tel" required maxLength={32} aria-invalid={Boolean(errors.phone)} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
        <small>Use a number you’re authorised to receive booking updates on.</small>
        {errors.phone && <p className="field-error">{errors.phone}</p>}
      </div>
      <label className="remember-travellers">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember these travellers for my next booking
      </label>
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  )
}
