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
  // trains and buses are reached from the home page's boxes and search panel, not the bar
  if (status === 'signed-in') return [home, events, { to: '/orders', label: 'My bookings' }]
  return [home, events]
}

// THE ADMIN CONSOLE: admins get their own interface. They never see the booking pages (the server refuses
// their bookings anyway): any address outside the console and their account sends them to the Overview.
export const ADMIN_HOME = '/admin'
export function adminCanOpen(pathname) {
  return pathname === ADMIN_HOME || pathname.startsWith(`${ADMIN_HOME}/`) || pathname === '/account'
}

// The console's sections (its sidebar; a row of tabs on phones). restrictions: the link with the "new" badge.
export const ADMIN_SECTIONS = [
  { to: '/admin', label: 'Overview', icon: 'grid', end: true },
  { to: '/admin/events', label: 'Events', icon: 'ticket' },
  { to: '/admin/bus', label: 'Bus trips', icon: 'bus' },
  { to: '/admin/train', label: 'Trains', icon: 'train' },
  { to: '/admin/support', label: 'Support inbox', icon: 'chat' },
  { to: '/admin/refunds', label: 'Refunds', icon: 'refund' },
  { to: '/admin/restrictions', label: 'Restrictions', icon: 'shield', restrictions: true },
  { to: '/admin/users', label: 'Users', icon: 'user' },
  { to: '/admin/system', label: 'System', icon: 'gear' },
  { to: '/admin/audit', label: 'Audit log', icon: 'list' },
]

// The account menu (and the "Account" group of the phone menu).
export function accountLinksFor(role) {
  if (role === 'admin') {
    return [
      { to: '/admin', label: 'Admin console', icon: 'grid' },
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
