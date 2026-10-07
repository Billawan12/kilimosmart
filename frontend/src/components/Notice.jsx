/** One place for success and error messages, so screen readers announce them. */
export default function Notice({ kind = 'error', children }) {
  if (!children) return null
  const style = kind === 'ok' ? 'border-ok/40 bg-ok-soft text-ok' : 'border-critical/40 bg-critical-soft text-critical'
  return <p role={kind === 'ok' ? 'status' : 'alert'} className={`mb-4 rounded-md border px-3 py-2 text-sm font-semibold ${style}`}>{children}</p>
}
