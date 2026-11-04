import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LANGS, useLang } from '../i18n'
import Field from '../components/Field'
import { homeFor, useAuth } from '../context/AuthContext'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const TEST_EMAILS = [
  'operator.juba@kilimosmart.example',
  'operator.bor@kilimosmart.example',
  'buyer1@kilimosmart.example',
  'admin@kilimosmart.example',
]

/** The one memorable element: a simulated moisture trace crossing the sorghum alert line. */
function MoistureTrace() {
  const y = (v) => 190 - v * 2.4
  const values = [45, 41, 38, 33, 29, 24, 19, 17]
  const points = values.map((v, i) => `${30 + i * 60},${y(v)}`).join(' ')
  return (
    <figure className="mt-10">
      <svg viewBox="0 0 480 220" role="img" aria-labelledby="trace-title trace-desc" className="w-full max-w-md">
        <title id="trace-title">Simulated soil moisture falling below the sorghum alert level</title>
        <desc id="trace-desc">
          A line falls from 45 percent to 17 percent over eight readings. It crosses the dashed 20 percent alert line, and the system queues an SMS.
        </desc>
        <line x1="30" y1="190" x2="460" y2="190" stroke="#FFFFFF" strokeOpacity="0.35" />
        <line x1="30" y1="20" x2="30" y2="190" stroke="#FFFFFF" strokeOpacity="0.35" />
        <text x="36" y="34" fill="#FFFFFF" fillOpacity="0.8" fontSize="12">Soil moisture (%)</text>
        <line x1="30" y1={y(20)} x2="460" y2={y(20)} stroke="#F5C2B9" strokeWidth="1.5" strokeDasharray="6 5" />
        <text x="36" y={y(20) + 18} fill="#F5C2B9" fontSize="12">Sorghum alert: below 20%</text>
        <polyline points={points} fill="none" stroke="#C9E8E4" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="378" cy={y(20)} r="6" fill="#F5C2B9" stroke="#0C3B39" strokeWidth="2" />
        <text x="378" y={y(20) - 16} fill="#FFFFFF" fontSize="13" fontWeight="600" textAnchor="middle">SMS queued</text>
        <text x="460" y="208" fill="#FFFFFF" fillOpacity="0.8" fontSize="12" textAnchor="end">Time</text>
      </svg>
      <figcaption className="mt-2 max-w-md text-sm text-white/80">
        Simulated reading. This prototype uses no physical sensors.
      </figcaption>
    </figure>
  )
}

export default function Login() {
  const { user, login } = useAuth()
  const { t, lang, setLang } = useLang()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={homeFor(user.role)} replace />

  function validate() {
    const next = {}
    if (!email.trim()) next.email = 'Enter your email address.'
    else if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Enter an email address like name@example.org.'
    if (!password) next.password = 'Enter your password.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(e) {
    e.preventDefault()
    setSubmitError('')
    if (!validate()) return
    setBusy(true)
    try {
      const signedIn = await login(email.trim(), password)
      const from = location.state?.from
      const inApp = from?.startsWith('/app')
      const allowed = inApp && (signedIn.role === 'BUYER' ? from.startsWith('/app/inventory') : !from.startsWith('/app/inventory'))
      navigate(allowed ? from : homeFor(signedIn.role), { replace: true })
    } catch (err) {
      setSubmitError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2">
      <section className="bg-night px-6 py-10 text-white sm:px-12 lg:flex lg:flex-col lg:justify-center lg:px-16">
        <a href="/" className="font-display text-2xl font-bold text-white">KilimoSmart</a>
        <h1 className="mt-8 max-w-md font-display text-3xl font-bold leading-tight text-white sm:text-4xl">
          Soil alerts by SMS. Pooled harvests for buyers.
        </h1>
        <p className="mt-4 max-w-md text-white/85">
          Cooperatives in Juba and Bor register their farmers and watch field conditions. Farmers get a short text when their crop needs attention.
        </p>
        <div className="hidden sm:block"><MoistureTrace /></div>
      </section>

      <section className="flex items-center px-6 py-10 sm:px-12 lg:px-16">
        <form onSubmit={onSubmit} noValidate className="mx-auto w-full max-w-sm space-y-5" aria-describedby={submitError ? 'login-error' : undefined}>
          <a href="/" className="text-sm font-semibold text-river underline">{t('Back to home')}</a>
          <h2 className="text-2xl font-bold">Sign in</h2>
          <p className="-mt-3 text-sm text-muted">For cooperative staff, NGO operators and wholesale buyers.</p>

          {submitError && (
            <p id="login-error" role="alert" className="rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm font-semibold text-critical">
              {submitError}
            </p>
          )}

          <Field label="Email" type="email" name="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />

          <Field label="Password" error={errors.password}>
            {(props) => (
              <div className="flex gap-2">
                <input {...props} type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="btn-quiet shrink-0" onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            )}
          </Field>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="text-center text-base text-muted">Buyer without an account? <Link to="/register" className="font-semibold text-river underline">Request access</Link></p>

          <div>
            <label htmlFor="login-lang" className="mb-1 block text-sm font-semibold">Language</label>
            <select id="login-lang" className="input" value={lang} onChange={(e) => setLang(e.target.value)}>
              {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>

          {import.meta.env.DEV && (
            <details className="rounded-md border border-line bg-surface p-3 text-sm">
              <summary className="cursor-pointer font-semibold">Test accounts (development only)</summary>
              <p className="mt-2 text-muted">The password is SEED_PASSWORD in backend/.env.</p>
              <ul className="mt-2 space-y-1">
                {TEST_EMAILS.map((addr) => (
                  <li key={addr}>
                    <button type="button" className="text-left text-river underline" onClick={() => setEmail(addr)}>{addr}</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </form>
      </section>
    </div>
  )
}
