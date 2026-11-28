// What the navigation offers to whom. The bar holds the SHORTCUTS (the places people go most); the
// account menu holds everything about "me". Plain data, so the rules can be tested without a browser.

// The bar's shortcuts.
export function shortcutsFor(status, role) {
  const home = { to: '/', label: 'Home', end: true }
  const events = { to: '/events', label: 'Events' }
  if (status === 'signed-in' && role === 'admin') {
    // admins run the sale: they don't book (the server refuses it too)
    return [home, events, { to: '/admin/events', label: 'Admin', match: '/admin' }]
  }
  const travel = [
    { to: '/book/train', label: 'Trains' },
    { to: '/book/bus', label: 'Buses' },
  ]
  if (status === 'signed-in') return [home, ...travel, events, { to: '/orders', label: 'My bookings' }]
  return [home, ...travel, events]
}

// The account menu (and the "Account" group of the phone menu).
export function accountLinksFor(role) {
  if (role === 'admin') {
    return [
      { to: '/admin/events', label: 'Admin console', icon: 'shield' },
      { to: '/account', label: 'Account & devices', icon: 'user' },
    ]
  }
  return [
    { to: '/orders', label: 'My bookings', icon: 'ticket' },
    { to: '/account', label: 'Account & devices', icon: 'user' },
    { to: '/support', label: 'Help & requests', icon: 'help' },
  ]
}

// A short name for the account button: the part of the email before the @ ("ann" for ann@example.com).
export function displayName(email) {
  if (typeof email !== 'string' || !email.includes('@')) return 'Account'
  return email.slice(0, email.indexOf('@')) || 'Account'
}
