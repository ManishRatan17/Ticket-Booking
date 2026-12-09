// The frame around every page. Customers: the navigation bar (shortcuts + the account menu; a ☰ menu on phones). Admins: the admin console
// pages, the Google sign-in result, the page itself, and the footer.
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { RestrictionBanner } from './RestrictionBanner.jsx'
import { RestrictionsLink } from './RestrictionsLink.jsx'
import { useAuth } from '../auth/useAuth.js'
import { Alert } from './Alert.jsx'
import { useDismiss } from '../hooks/useDismiss.js'
import { Icon } from './Icon.jsx'
import { AccountMenu } from './AccountMenu.jsx'
import { ADMIN_HOME, ADMIN_SECTIONS, accountLinksFor, adminCanOpen, displayName, shortcutsFor } from '../lib/navigation.js'
import { applyTheme, readTheme, saveTheme, toggleTheme } from '../lib/colorScheme.js'
import { consumeGoogleReturnTo, loginStateFrom } from '../lib/returnTo.js'
import { errorMessage } from '../lib/errorMessages.js'

function ThemeToggle({ theme, onToggle }) {
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-pressed={dark}
      title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={onToggle}
    >
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  )
}

function NavBar({ theme, onToggleTheme }) {
  const { status, user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false) // the phone menu
  const [openedAt, setOpenedAt] = useState(location.pathname)
  // Close the phone menu when the page changes (state adjusted during render, no effect needed).
  if (openedAt !== location.pathname) {
    setOpenedAt(location.pathname)
    setOpen(false)
  }
  // Escape or a tap outside the bar closes it; after Escape, the keyboard focus returns to ☰.
  const bar = useRef(null)
  const toggle = useRef(null)
  useDismiss(bar, open, (reason) => {
    setOpen(false)
    if (reason === 'escape') toggle.current?.focus()
  })

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  const shortcuts = shortcutsFor(status, user?.role)
  const signedIn = status === 'signed-in'
  // the phone menu's Account group: the account links the shortcuts don't already show
  const accountLinks = signedIn ? accountLinksFor(user.role).filter((l) => !shortcuts.some((s) => s.to === l.to)) : []
  return (
    <header className="navbar" ref={bar}>
      <div className="navbar__inner">
        <Link to="/" className="brand">
          <span className="brand__mark" aria-hidden="true">
            <Icon name="ticket" />
          </span>
          <span className="brand__name">
            Flash-Sale Tickets
            <small>Travel &amp; events</small>
          </span>
        </Link>
        <nav id="main-nav" aria-label="Main" className={open ? 'navbar__nav is-open' : 'navbar__nav'}>
          {shortcuts.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={link.match ? () => (location.pathname.startsWith(link.match) ? 'active' : undefined) : undefined}
            >
              {link.label}
            </NavLink>
          ))}
          {signedIn && (
            <div className="navbar__account-group">
              <p className="navbar__account-title">
                <span className="user-chip__avatar" aria-hidden="true">
                  {displayName(user.email)[0]?.toUpperCase()}
                </span>
                <span>
                  <small>Signed in as</small>
                  {user.email}
                </span>
              </p>
              {accountLinks.map((link) => (
                <NavLink key={link.to} to={link.to}>
                  <Icon name={link.icon} />
                  {link.label}
                </NavLink>
              ))}
              <button type="button" className="navbar__logout" onClick={handleLogout}>
                <Icon name="logout" />
                Log out
              </button>
            </div>
          )}
          {status === 'signed-out' && (
            <>
              <NavLink to="/login" state={loginStateFrom(location)}>
                Log in
              </NavLink>
              <Link to="/register" state={loginStateFrom(location)} className="button button-small">
                Register
              </Link>
            </>
          )}
        </nav>
        <div className="navbar__actions">
          {signedIn && <AccountMenu user={user} onLogout={handleLogout} />}
          <button
            ref={toggle}
            type="button"
            className="navbar__toggle"
            aria-expanded={open}
            aria-controls="main-nav"
            aria-label={open ? 'Close the menu' : 'Open the menu'}
            onClick={() => setOpen(!open)}
          >
            {open ? '✕' : '☰'}
          </button>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </div>
    </header>
  )
}

// THE ADMIN CONSOLE: a different interface for admins. A dark sidebar with the console's sections (a row of
// tabs on phones), a slim top bar with the account menu, and the page. No customer navbar, booking pages,
// footer.
function AdminConsole({ user, page, theme, onToggleTheme }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  async function handleLogout() {
    await logout()
    navigate('/login')
  }
  return (
    <div className="console">
      <aside className="console__sidebar" aria-label="Admin console">
        <Link to={ADMIN_HOME} className="brand console__brand">
          <span className="brand__mark" aria-hidden="true">
            <Icon name="ticket" />
          </span>
          <span className="brand__name">
            Flash-Sale Tickets
            <small>Admin console</small>
          </span>
        </Link>
        <nav className="console__nav" aria-label="Console sections">
          {ADMIN_SECTIONS.map((s) =>
            s.restrictions ? (
              <RestrictionsLink key={s.to} icon={<Icon name={s.icon} />} />
            ) : (
              <NavLink key={s.to} to={s.to} end={s.end}>
                <Icon name={s.icon} />
                <span className="admin-nav__label">{s.label}</span>
              </NavLink>
            ),
          )}
        </nav>
      </aside>
      <div className="console__main">
        <header className="console__topbar">
          <p className="console__context">
            <Icon name="shield" />
            Admin console
          </p>
          <div className="console__actions">
            <AccountMenu user={user} onLogout={handleLogout} />
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </div>
        </header>
        {page}
      </div>
    </div>
  )
}

// After Google, the server redirects to /?login=google | cancelled | failed&reason=CODE.
function readGoogleResult(params) {
  const login = params.get('login')
  if (login === 'failed') return { kind: 'error', text: errorMessage(params.get('reason')) }
  if (login === 'cancelled') return { kind: 'info', text: 'Google sign-in was cancelled.' }
  return null // 'google' = success: the signed-in user appears by itself
}

// Coming back from Google is a full page load, so the Layout is created fresh: read the
// result ONCE when it's created, then tidy the address bar.
function GoogleResult() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [result] = useState(() => readGoogleResult(params))
  const loginParam = params.get('login')

  useEffect(() => {
    if (!loginParam) return
    if (loginParam === 'google') {
      const target = consumeGoogleReturnTo()
      if (target !== '/') {
        navigate(target, { replace: true })
        return
      }
    } else if (loginParam === 'cancelled') {
      consumeGoogleReturnTo()
    }
    setParams({}, { replace: true })
  }, [loginParam, navigate, setParams])

  return result && <Alert kind={result.kind}>{result.text}</Alert>
}

export function Layout() {
  const { user } = useAuth() // for the "account restricted" banner on every page (Phase 5e)
  const location = useLocation()
  const [theme, setTheme] = useState(readTheme)
  function handleToggleTheme() {
    const next = toggleTheme(theme)
    setTheme(next)
    applyTheme(next)
    saveTheme(next)
  }
  const admin = user?.role === 'admin'
  // admins stay in their console: the booking side sends them to the Overview
  if (admin && !adminCanOpen(location.pathname)) return <Navigate to={ADMIN_HOME} replace />
  // the home page runs edge to edge (its navy hero); every other page sits in the reading column
  const home = location.pathname === '/'
  const page = (
    <main className={admin ? 'app app--admin' : home ? 'app app--home' : 'app'} key={location.pathname}>
      <GoogleResult />
      <RestrictionBanner restriction={user?.restriction} />
      <Outlet />
    </main>
  )
  if (admin) return <AdminConsole user={user} page={page} theme={theme} onToggleTheme={handleToggleTheme} />
  return (
    <div className="shell">
      <NavBar theme={theme} onToggleTheme={handleToggleTheme} />
      {page}
      <footer className="footer">
        <div className="container">
          <div className="footer__grid">
            <div>
              <Link to="/" className="brand footer__brand">
                <span className="brand__mark" aria-hidden="true">
                  <Icon name="ticket" />
                </span>
                <span className="brand__name">Flash-Sale Tickets</span>
              </Link>
              <p className="footer__blurb">Trains, buses, movies and flights. Fair, fast and bot-proof, even on the busiest day.</p>
            </div>
            <nav aria-label="Book">
              <h4>Book</h4>
              <ul className="footer__links">
                <li>
                  <Link to="/book/train">Trains</Link>
                </li>
                <li>
                  <Link to="/book/bus">Buses</Link>
                </li>
                <li>
                  <Link to="/events">Events</Link>
                </li>
              </ul>
            </nav>
            <nav aria-label="Account">
              <h4>Account</h4>
              <ul className="footer__links">
                <li>
                  <Link to="/orders">My bookings</Link>
                </li>
                <li>
                  <Link to="/account">Account &amp; devices</Link>
                </li>
              </ul>
            </nav>
            <nav aria-label="Help">
              <h4>Help</h4>
              <ul className="footer__links">
                <li>
                  <Link to="/support">Help &amp; requests</Link>
                </li>
              </ul>
            </nav>
          </div>
          <div className="footer__bottom">
            <span>© 2026 Flash-Sale Tickets</span>
            <span>Fair, fast, bot-proof</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
