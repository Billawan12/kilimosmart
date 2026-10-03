import { useId } from 'react'

/** Label + input + inline error, wired together for screen readers. */
export default function Field({ label, error, hint, children, ...inputProps }) {
  const id = useId()
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
  const control = children
    ? children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy, className: `input ${error ? 'input-error' : ''}` })
    : <input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={`input ${error ? 'input-error' : ''}`} {...inputProps} />
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      {control}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1 text-xs font-semibold text-critical">{error}</p>}
    </div>
  )
}
