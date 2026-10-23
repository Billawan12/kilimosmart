import { useEffect, useState } from 'react'

/** Tells the person when the phone has no connection, so saved data is never mistaken for live data. */
export default function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  if (online) return null
  return (
    <p role="status" className="no-print sticky top-0 z-30 bg-gold-soft px-4 py-2 text-center text-sm font-semibold text-warn">
      You are offline. Pages show what was loaded last, and changes cannot be saved until you reconnect.
    </p>
  )
}
