// "My account": who I am, shortcuts to my bookings and help, and every device where I'm signed in (step A5).
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listSessions, revokeSession } from '../api/auth.js'
import { forgetTraveller, listTravellers } from '../api/travellers.js'
import { GENDER_SHORT } from '../lib/savedTravellers.js'
import { useAuth } from '../auth/useAuth.js'
import { Alert } from '../components/Alert.jsx'
import { errorMessage } from '../lib/errorMessages.js'
import { describeDevice, formatDate, timeAgo } from '../lib/format.js'
import { displayName } from '../lib/navigation.js'
import { Icon } from '../components/Icon.jsx'

export function AccountPage() {
  const { user, logoutAll } = useAuth()
  const navigate = useNavigate()
  const [sessions, setSessions] = useState(null) // null = still loading
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null) // which button is working right now
  const [travellers, setTravellers] = useState(null) // my saved travellers

  const load = useCallback(async () => {
    try {
      const { sessions } = await listSessions()
      setSessions(sessions)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  // First load. State is set only in the callbacks (see AuthProvider for why).
  useEffect(() => {
    let active = true
    listSessions().then(
      ({ sessions }) => active && setSessions(sessions),
      (err) => active && setError(errorMessage(err)),
    )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    listTravellers().then(({ travellers: list }) => active && setTravellers(list), () => active && setTravellers([]))
    return () => {
      active = false
    }
  }, [])

  async function handleForget(id) {
    setBusyId(`t${id}`)
    try {
      await forgetTraveller(id)
      setTravellers((list) => list.filter((t) => t.id !== id))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function handleRevoke(id) {
    setBusyId(id)
    try {
      await revokeSession(id) // that device is signed out at once (Redis revocation, step A5)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function handleLogoutAll() {
    // A browser confirm() is plain but honest: this can't be undone.
    if (!window.confirm('Sign out on every device, including this one?')) return
    setBusyId('all')
    try {
      await logoutAll()
      navigate('/login', { replace: true, state: { notice: 'You were signed out on every device.' } })
    } catch (err) {
      setError(errorMessage(err))
      setBusyId(null)
    }
  }

  const name = displayName(user.email)
  const shortcuts = user.role === 'admin'
    ? [{ to: '/admin/events', icon: 'shield', title: 'Admin console', text: 'Events, trips, refunds, users and the system.' }]
    : [
        { to: '/orders', icon: 'ticket', title: 'My bookings', text: 'Tickets, trips and refunds, all in one place.' },
        { to: '/support', icon: 'help', title: 'Help & requests', text: 'Ask a question or follow up on one.' },
      ]

  return (
    <section className="account-page">
      <header className="account-hero">
        <span className="account-hero__avatar" aria-hidden="true">
          {name[0]?.toUpperCase()}
        </span>
        <div className="account-hero__who">
          <h1>{name}</h1>
          <p>{user.email}</p>
          <p className="account-hero__meta">
            <span className="chip chip--soon">{user.role === 'admin' ? 'Admin' : 'Customer'}</span>
            {user.createdAt && <span>Member since {formatDate(user.createdAt)}</span>}
          </p>
        </div>
      </header>

      <div className="account-shortcuts">
        {shortcuts.map((s) => (
          <Link key={s.to} to={s.to} className="account-shortcut">
            <span className="trust__icon">
              <Icon name={s.icon} />
            </span>
            <span>
              <strong>{s.title}</strong>
              <span className="muted">{s.text}</span>
            </span>
            <Icon name="arrow" className="icon account-shortcut__go" />
          </Link>
        ))}
      </div>

      <section className="account-section" aria-labelledby="travellers-title">
        <div className="account-section__head">
          <div>
            <h2 id="travellers-title">Saved travellers</h2>
            <p className="muted">People you've booked for, to fill the passenger form in one tap. Only you can see them.</p>
          </div>
        </div>
        {travellers === null ? (
          <p className="muted">Loading…</p>
        ) : travellers.length === 0 ? (
          <p className="muted">None yet. Tick "Remember these travellers" when you give passenger details.</p>
        ) : (
          <ul className="traveller-list">
            {travellers.map((t) => (
              <li key={t.id} className="traveller-row">
                <span className="user-chip__avatar" aria-hidden="true">
                  {t.name[0]?.toUpperCase()}
                </span>
                <span className="traveller-row__who">
                  <strong>{t.name}</strong>
                  <span className="muted">
                    {t.age} · {GENDER_SHORT[t.gender]}
                  </span>
                </span>
                <button type="button" className="button button-secondary button-small" disabled={busyId !== null} onClick={() => handleForget(t.id)}>
                  {busyId === `t${t.id}` ? 'Removing…' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="account-section" aria-labelledby="devices-title">
        <div className="account-section__head">
          <div>
            <h2 id="devices-title">Devices &amp; security</h2>
            <p className="muted">Every device where you're signed in. Sign out one you don't recognise.</p>
          </div>
        </div>
        <Alert>{error}</Alert>

        {sessions === null && !error ? (
          <p className="muted">Loading…</p>
        ) : (
          <ul className="session-list">
            {sessions?.map((session) => (
              <li key={session.id} className="panel session">
                <div>
                  <strong>{describeDevice(session.userAgent)}</strong>
                  {session.current && <span className="badge">This device</span>}
                  <p className="muted">
                    Last active {timeAgo(session.lastUsedAt)} · signed in {formatDate(session.createdAt)}
                    {session.ip && ` · ${session.ip}`}
                  </p>
                </div>
                {!session.current && (
                  <button type="button" className="button button-secondary button-small" disabled={busyId !== null} onClick={() => handleRevoke(session.id)}>
                    {busyId === session.id ? 'Signing out…' : 'Sign out'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="account-danger">
          <div>
            <strong>Sign out everywhere</strong>
            <p className="muted">
              Do this if you lost a device or think someone else is using your account. To change your password, use <em>Forgot password</em> on the login page.
            </p>
          </div>
          <button type="button" className="button button-danger" disabled={busyId !== null} onClick={handleLogoutAll}>
            {busyId === 'all' ? 'Signing out…' : 'Sign out everywhere'}
          </button>
        </div>
      </section>
    </section>
  )
}
