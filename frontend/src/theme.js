// Light, dark, or follow the device. The choice is a per-browser convenience, so a blocked or empty store just means "follow the device".
const KEY = 'kilimosmart.theme'
export const THEMES = ['system', 'light', 'dark']

export function getTheme() {
  try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'system' } catch { return 'system' }
}
export function saveTheme(v) {
  try { localStorage.setItem(KEY, v) } catch { /* the choice lasts until the page is closed */ }
}
export function isDark(theme) {
  return theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
}
/** Dark applies only inside the signed-in app. The public pages keep their own look. */
export function applyTheme(theme, inApp = true) {
  document.documentElement.classList.toggle('dark', inApp && isDark(theme))
}
