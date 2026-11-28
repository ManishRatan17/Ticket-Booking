// The site's themes (styles/themes.css). The chosen one is stored per browser and applied as
// <html data-theme="…">. root / storage can be passed in (tests run without a browser).
export const THEMES = [
  { key: 'premium', name: 'Premium travel', mood: 'Navy and one amber accent, clean and confident' },
  { key: 'sketchbook', name: 'Sketchbook', mood: 'Doodle · paper, pastels and ink, live handwriting' },
  { key: 'twilight', name: 'Twilight Indigo', mood: 'Light · indigo to violet' },
  { key: 'midnight-neon', name: 'Midnight Neon', mood: 'Dark · cyan and magenta glow' },
  { key: 'aurora-glass', name: 'Aurora Glass', mood: 'Dark · aurora gradients, frosted glass' },
  { key: 'sunset-coral', name: 'Sunset Coral', mood: 'Light · warm coral to pink' },
  { key: 'emerald-fresh', name: 'Emerald Fresh', mood: 'Light · crisp emerald and teal' },
  { key: 'graphite-mono', name: 'Graphite Mono', mood: 'Light · black, white, one lime accent' },
  { key: 'comic-pop', name: 'Comic Pop', mood: 'Playful · ink outlines, sticker shadows' },
  { key: 'anime-sakura', name: 'Anime Sakura', mood: 'Playful · pastel, anime sunsets, sakura petals' },
]
export const DEFAULT_THEME = 'premium'
// v3: Premium travel became the default (2026-11-28); a choice saved while trying earlier themes is ignored once
const STORAGE_KEY = 'theme.v3'
const known = (key) => THEMES.some((t) => t.key === key)

export function savedTheme(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(STORAGE_KEY)
    return known(value) ? value : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME // storage blocked (private mode, settings): the default
  }
}

export function applyTheme(key, { root = globalThis.document?.documentElement, storage = globalThis.localStorage } = {}) {
  const theme = known(key) ? key : DEFAULT_THEME
  if (root) root.dataset.theme = theme
  try {
    storage?.setItem(STORAGE_KEY, theme)
  } catch {
    // not remembered; still applied for this visit
  }
  return theme
}
