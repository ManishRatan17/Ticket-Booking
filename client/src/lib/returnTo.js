// Safe post-login redirect helpers: keeps visitors on the page they came from (including query
// strings like ?from=...&to=...), blocks open redirects, and survives full-page Google OAuth.
const AUTH_PATHS = ['/login', '/register', '/forgot-password', '/reset-password']
export const GOOGLE_RETURN_KEY = 'auth.returnTo'

export function currentPath(location) {
  return `${location?.pathname ?? '/'}${location?.search ?? ''}`
}

export function safeReturnTo(from) {
  if (typeof from !== 'string') return '/'
  if (!from.startsWith('/') || from.startsWith('//')) return '/'
  const [pathAndQuery] = from.split('#')
  const qIndex = pathAndQuery.indexOf('?')
  const pathOnly = qIndex === -1 ? pathAndQuery : pathAndQuery.slice(0, qIndex)
  if (AUTH_PATHS.includes(pathOnly)) return '/'
  if (pathOnly === '/' && qIndex !== -1) {
    const params = new URLSearchParams(pathAndQuery.slice(qIndex + 1))
    if (params.has('login')) return '/'
  }
  return from
}

export function loginStateFrom(location) {
  const path = currentPath(location)
  const safe = safeReturnTo(path)
  return safe === '/' ? undefined : { from: safe }
}

export function saveGoogleReturnTo(from, storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  try {
    const safe = safeReturnTo(from)
    if (safe === '/') storage?.removeItem(GOOGLE_RETURN_KEY)
    else storage?.setItem(GOOGLE_RETURN_KEY, safe)
  } catch {
    // ignore storage errors
  }
}

export function consumeGoogleReturnTo(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  try {
    const raw = storage?.getItem(GOOGLE_RETURN_KEY)
    storage?.removeItem(GOOGLE_RETURN_KEY)
    return safeReturnTo(raw)
  } catch {
    return '/'
  }
}
