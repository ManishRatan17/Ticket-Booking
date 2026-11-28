// The frame around every page: the navigation bar (shortcuts + the account menu; a ☰ menu on phones), the admin sidebar on /admin
// pages, the Google sign-in result, the page itself, and the footer.
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { RestrictionBanner } from './RestrictionBanner.jsx'
import { RestrictionsLink } from './RestrictionsLink.jsx'
import { useAuth } from '../auth/useAuth.js'
import { Alert } from './Alert.jsx'
import { ThemePicker } from './ThemePicker.jsx'
import { useDismiss } from '../hooks/useDismiss.js'
import { Icon } from './Icon.jsx'
import { AccountMenu } from './AccountMenu.jsx'
import { accountLinksFor, displayName, shortcutsFor } from '../lib/navigation.js'
import { errorMessage } from '../lib/errorMessages.js'

// Admin pages, in the sidebar (admins run the sale: they don't buy or ask for help; the server refuses it too).
const ADMIN_LINKS = [
  { to: '/admin/events', label: 'Manage events', icon: '🎟' },
  { to: '/admin/trips', label: 'Trips', icon: '🚆' },
  { to: '/admin/support', label: 'Support inbox', icon: '💬' },
  { to: '/admin/refunds', label: 'Refunds', icon: '↩️' },
  { restrictions: true, icon: '🛡' },
  { to: '/admin/users', label: 'Users', icon: '👥' },
  { to: '/admin/system', label: 'System', icon: '⚙️' },
  { to: '/admin/audit', label: 'Audit log', icon: '📜' },
]

function NavBar() {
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
              <NavLink to="/login">Log in</NavLink>
              <Link to="/register" className="button button-small">
                Register
              </Link>
            </>
          )}
        </nav>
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
      </div>
    </header>
  )
}

function AdminSidebar() {
  return (
    <aside className="admin-sidebar" aria-label="Admin">
      <p className="admin-sidebar__title">Admin</p>
      <nav>
        {ADMIN_LINKS.map((l) =>
          l.restrictions ? (
            <RestrictionsLink key="restrictions" icon={l.icon} />
          ) : (
            <NavLink key={l.to} to={l.to}>
              <span aria-hidden="true">{l.icon}</span> {l.label}
            </NavLink>
          ),
        )}
      </nav>
    </aside>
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
  const [result] = useState(() => readGoogleResult(params))
  const hasLoginParam = params.has('login')

  useEffect(() => {
    if (hasLoginParam) setParams({}, { replace: true })
  }, [hasLoginParam, setParams])

  return result && <Alert kind={result.kind}>{result.text}</Alert>
}

export function Layout() {
  const { user } = useAuth() // for the "account restricted" banner on every page (Phase 5e)
  const location = useLocation()
  const adminArea = user?.role === 'admin' && location.pathname.startsWith('/admin')
  // the home page runs edge to edge (its navy hero); every other page sits in the reading column
  const home = location.pathname === '/'
  const page = (
    <main className={adminArea ? 'app app--admin' : home ? 'app app--home' : 'app'} key={location.pathname}>
      <GoogleResult />
      <RestrictionBanner restriction={user?.restriction} />
      <Outlet />
    </main>
  )
  return (
    <div className="shell">
      <NavBar />
      {adminArea ? (
        <div className="admin-shell">
          <AdminSidebar />
          {page}
        </div>
      ) : (
        page
      )}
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
      <ThemePicker />
    </div>
  )
}
