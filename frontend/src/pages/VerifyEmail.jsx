import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'

export default function VerifyEmail() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [state, setState] = useState({ status: token ? 'working' : 'error', message: token ? '' : 'This link is missing its code. Open the link from your email again.' })

  useEffect(() => {
    if (!token) return
    let alive = true
    api.verifyEmail(token)
      .then((r) => alive && setState({ status: 'ok', message: r.message }))
      .catch((e) => alive && setState({ status: 'error', message: e.message }))
    return () => { alive = false }
  }, [token])

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-10">
      <div className="w-full max-w-md space-y-5" role="status" aria-live="polite">
        <a href="/" className="font-display text-2xl font-bold">KilimoSmart</a>
        <h1 className="text-2xl font-bold">{state.status === 'working' ? 'Confirming your email…' : state.status === 'ok' ? 'Email confirmed' : 'We could not confirm your email'}</h1>
        {state.message && (
          <p className={`rounded-md border px-4 py-3 text-lg ${state.status === 'ok' ? 'border-ok/40 bg-ok-soft text-ok' : 'border-critical/40 bg-critical-soft text-critical'}`}>{state.message}</p>
        )}
        {state.status === 'error' && <p className="text-base text-muted">You can ask for a new link on the <Link to="/register" className="font-semibold text-river underline">request access page</Link>.</p>}
        <Link to="/login" className="btn-primary w-full">Go to sign in</Link>
      </div>
    </main>
  )
}
