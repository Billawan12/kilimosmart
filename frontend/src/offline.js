// Registers the service worker (production builds only) and clears saved data when the signed-in person changes.
export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}

/** Called on sign-in and sign-out so one person's saved data is never shown to the next. */
export function forgetSavedData() {
  try { if ('caches' in window) caches.delete('kilimosmart-data') } catch { /* nothing saved */ }
}
