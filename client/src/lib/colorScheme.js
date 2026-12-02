// Light / Dark theme preference persisted in localStorage, defaulting to dark.
export const THEME_KEY = 'app.colorScheme'

export function readTheme(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const saved = storage?.getItem(THEME_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyTheme(theme, root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (root) root.dataset.theme = theme
}

export function saveTheme(theme, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    storage?.setItem(THEME_KEY, theme)
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function toggleTheme(current) {
  return current === 'dark' ? 'light' : 'dark'
}
