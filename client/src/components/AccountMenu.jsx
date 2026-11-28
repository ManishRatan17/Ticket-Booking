// The account menu (laptops; on phones the same links are an "Account" group in the ☰ panel): who is
// signed in, their account pages, and Log out. A disclosure button + panel: closes on Escape (focus
// back on the button), a tap outside, or moving to another page.
import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useDismiss } from '../hooks/useDismiss.js'
import { accountLinksFor, displayName } from '../lib/navigation.js'
import { formatDate } from '../lib/format.js'
import { Icon } from './Icon.jsx'

export function AccountMenu({ user, onLogout }) {
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [openedAt, setOpenedAt] = useState(location.pathname)
  if (openedAt !== location.pathname) {
    setOpenedAt(location.pathname)
    setOpen(false)
  }
  const box = useRef(null)
  const button = useRef(null)
  useDismiss(box, open, (reason) => {
    setOpen(false)
    if (reason === 'escape') button.current?.focus()
  })

  const name = displayName(user.email)
  const initial = name[0]?.toUpperCase() ?? '?'
  return (
    <div className="account-menu" ref={box}>
      <button
        ref={button}
        type="button"
        className="account-menu__button"
        aria-expanded={open}
        aria-controls="account-menu-panel"
        aria-label={`${name}: account menu`}
        onClick={() => setOpen(!open)}
      >
        <span className="user-chip__avatar" aria-hidden="true">
          {initial}
        </span>
        <span className="account-menu__name">{name}</span>
        <Icon name="chevron" className="icon account-menu__chevron" />
      </button>
      {open && (
        <div id="account-menu-panel" className="account-menu__panel">
          <div className="account-menu__who">
            <span className="user-chip__avatar account-menu__avatar" aria-hidden="true">
              {initial}
            </span>
            <div>
              <small>Signed in as</small>
              <strong>{user.email}</strong>
              <span className="account-menu__role">
                {user.role === 'admin' ? 'Admin' : 'Customer'}
                {user.createdAt && ` · since ${formatDate(user.createdAt)}`}
              </span>
            </div>
          </div>
          <ul className="account-menu__list">
            {accountLinksFor(user.role).map((link) => (
              <li key={link.to}>
                <Link to={link.to} className="account-menu__item">
                  <Icon name={link.icon} />
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="account-menu__item account-menu__logout" onClick={onLogout}>
            <Icon name="logout" />
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
