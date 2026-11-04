import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api } from '../api/client'
import Field from '../components/Field'
import { homeFor, useAuth } from '../context/AuthContext'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export default function Register() {
  const { user } = useAuth()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [resent, setResent] = useState('')
  if (user) return <Navigate to={homeFor(user.role)} replace />
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function validate() {
    const e = {}
    const name = form.name.trim(), email = form.email.trim(), pw = form.password
    if (!name) e.name = 'Enter your full name.'
    else if (name.length < 2 || name.length > 100) e.name = 'Use between 2 and 100 characters.'
    if (!email) e.email = 'Enter your email address.'
    else if (!EMAIL_PATTERN.test(email)) e.email = 'Enter an email address like name@example.org.'
    const local = email.split('@')[0].toLowerCase()
    if (!pw) e.password = 'Choose a password.'
    else if (pw.length < 10) e.password = 'Use at least 10 characters. A short sentence works well.'
    else if (new TextEncoder().encode(pw).length > 72) e.password = 'That password is too long. Use 72 bytes or fewer.'
    else if (pw.toLowerCase() === email.toLowerCase() || (local.length >= 4 && pw.toLowerCase().includes(local))) e.password = 'Do not use your email address in your password.'
    if (!form.confirm) e.confirm = 'Type your password again.'
    else if (form.confirm !== pw) e.confirm = 'The two passwords do not match.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function onSubmit(ev) {
    ev.preventDefault()
    setSubmitError('')
    if (!validate()) return
    setBusy(true)
    try {
      const r = await api.register(form.name.trim(), form.email.trim(), form.password)
      setDone(r.message)
    } catch (err) {
      setSubmitError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2">
      <section className="bg-night px-6 py-10 text-white sm:px-12 lg:flex lg:flex-col lg:justify-center lg:px-16">
        <a href="/" className="font-display text-2xl font-bold text-white">KilimoSmart</a>
        <h1 className="mt-8 max-w-md font-display text-3xl font-bold leading-tight text-white sm:text-4xl">Buyers: see the cooperative harvest.</h1>
        <p className="mt-4 max-w-md text-lg text-white/90">Request access to browse available sorghum and groundnut by county, with prices in South Sudanese pounds.</p>
        <ul className="mt-8 max-w-md space-y-3 text-lg text-white/90">
          {['You confirm your email address first', 'An administrator then reviews the request', 'You sign in once it is approved', 'You never see farmers’ phone numbers'].map((t) => <li key={t} className="flex gap-3"><span className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#E6B94A]" />{t}</li>)}
        </ul>
        <p className="mt-8 max-w-md text-base text-white/80">Cooperative staff do not register here. Their accounts are created by an administrator.</p>
      </section>

      <section className="flex items-center px-6 py-10 sm:px-12 lg:px-16">
        {done ? (
          <div className="mx-auto w-full max-w-sm space-y-5" role="status">
            <h2 className="text-2xl font-bold">Request received</h2>
            <p className="rounded-md border border-ok/40 bg-ok-soft px-4 py-3 text-lg text-ok">{done}</p>
            <p className="text-base text-muted">
              No email yet? Check your spam folder, or{' '}
              <button type="button" className="font-semibold text-river underline" onClick={() => api.resendVerification(form.email.trim()).then((x) => setResent(x.message)).catch((e) => setResent(e.message))}>send the link again</button>.
            </p>
            {resent && <p role="status" className="text-sm font-semibold text-ok">{resent}</p>}
            <Link to="/login" className="btn-primary w-full">Back to sign in</Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="mx-auto w-full max-w-sm space-y-5">
            <Link to="/login" className="text-sm font-semibold text-river underline">Back to sign in</Link>
            <h2 className="text-2xl font-bold">Request buyer access</h2>
            {submitError && <p role="alert" className="rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm font-semibold text-critical">{submitError}</p>}
            <Field label="Full name" name="name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
            <Field label="Email" type="email" name="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
            <Field label="Password" error={errors.password} hint="At least 10 characters.">
              {(props) => (
                <div className="flex gap-2">
                  <input {...props} type={show ? 'text' : 'password'} name="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
                  <button type="button" className="btn-quiet shrink-0" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
                </div>
              )}
            </Field>
            <Field label="Confirm password" type={show ? 'text' : 'password'} name="confirm" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
            <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Request access'}</button>
          </form>
        )}
      </section>
    </div>
  )
}
