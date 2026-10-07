export const PHONE = /^\+211\d{9}$/

/** SQLite timestamps are UTC without a zone marker; readings from nodes are ISO with one. */
export function when(ts) {
  if (!ts) return ''
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}
export const kg = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`
export const ssp = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} SSP`

/** Split an ApiError into per-field messages and a form-level message. */
export function apiErrors(err) {
  return { fields: err.fields || {}, message: err.status === 422 ? 'Check the highlighted fields.' : err.message }
}
