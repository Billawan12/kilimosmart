import { useEffect, useId, useRef } from 'react'
import Icon from './Icon'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * A panel that slides in from the right, for forms and detail views, so the page behind keeps its place.
 * Escape and the close button close it, unless `locked` (used when something must be read before leaving).
 * Focus moves into the panel, stays inside while it is open, and returns to the button that opened it.
 */
export default function Drawer({ title, subtitle, onClose, locked = false, wide = false, children }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const before = document.activeElement
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    function onKey(e) {
      if (e.key === 'Escape' && !locked) { e.stopPropagation(); onClose() }
      if (e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll(FOCUSABLE)]
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      if (before && document.contains(before)) before.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="drawer-scrim absolute inset-0 bg-night/50" onClick={locked ? undefined : onClose} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={`drawer-panel relative flex h-full w-full flex-col overflow-y-auto bg-ground shadow-2xl outline-none ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-ground/95 px-6 py-5 backdrop-blur">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-2xl font-bold leading-tight">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          {!locked && (
            <button type="button" onClick={onClose} className="btn-quiet shrink-0 px-3 py-2" aria-label="Close panel"><Icon name="close" className="h-4 w-4" /></button>
          )}
        </div>
        <div className="flex-1 px-6 py-6">{children}</div>
      </div>
    </div>
  )
}
