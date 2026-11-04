import { useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors } from '../utils'

const ROLE = { ADMIN: 'Administrator', OPERATOR: 'Operator', BUYER: 'Buyer' }
const PASSWORD_HINT = 'At least 10 characters. Not a common password, and not your email.'

function NewAccount({ coops, onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ full_name: '', email: '', password: '', role: 'OPERATOR', cooperative_id: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (f.full_name.trim().length < 2) e.full_name = 'Enter the person’s full name.'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) e.email = 'Enter an email address like name@example.org.'
    if (f.password.length < 10) e.password = 'Use at least 10 characters.'
    if (f.role === 'OPERATOR' && !f.cooperative_id) e.cooperative_id = 'Choose the cooperative this operator works for.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.createStaff({ full_name: f.full_name.trim(), email: f.email.trim(), password: f.password, role: f.role, ...(f.role === 'OPERATOR' ? { cooperative_id: Number(f.cooperative_id) } : {}) })
      toast(`${f.full_name.trim()} can now sign in.`)
      onDone(); onClose()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  return (
    <Drawer title="Add a staff account" subtitle="Operators run one cooperative. Administrators see all of them." onClose={onClose}>
      <form onSubmit={save} noValidate className="grid gap-5" aria-label="Add a staff account">
        {formError && <Notice>{formError}</Notice>}
        <Field label="Full name" value={f.full_name} onChange={set('full_name')} error={errors.full_name} autoComplete="off" />
        <Field label="Email" type="email" value={f.email} onChange={set('email')} error={errors.email} autoComplete="off" />
        <Field label="Role" error={errors.role}>
          {(p) => <select {...p} value={f.role} onChange={set('role')}><option value="OPERATOR">Operator</option><option value="ADMIN">Administrator</option></select>}
        </Field>
        {f.role === 'OPERATOR' && (
          <Field label="Cooperative" error={errors.cooperative_id}>
            {(p) => <select {...p} value={f.cooperative_id} onChange={set('cooperative_id')}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name} ({c.county_name})</option>)}</select>}
          </Field>
        )}
        <Field label="Starting password" type="text" value={f.password} onChange={set('password')} error={errors.password} hint={`${PASSWORD_HINT} Tell them in person; they can ask you to change it later.`} autoComplete="off" />
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add account'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Drawer>
  )
}

function NewCooperative({ onClose, onDone }) {
  const toast = useToast()
  const { data: regions } = useLoad(() => api.regions(), [])
  const [f, setF] = useState({ name: '', state_name: '', county_name: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (f.name.trim().length < 2) e.name = 'Enter the cooperative’s name.'
    if (f.state_name.trim().length < 2) e.state_name = 'Enter the state.'
    if (f.county_name.trim().length < 2) e.county_name = 'Enter the county.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.createCooperative({ name: f.name.trim(), state_name: f.state_name.trim(), county_name: f.county_name.trim() })
      toast(`${f.name.trim()} added.`)
      onDone(); onClose()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  return (
    <Drawer title="Add a cooperative" subtitle="After adding it, create an operator account for it." onClose={onClose}>
      <form onSubmit={save} noValidate className="grid gap-5" aria-label="Add a cooperative">
        {formError && <Notice>{formError}</Notice>}
        <Field label="Cooperative name" value={f.name} onChange={set('name')} error={errors.name} autoComplete="off" />
        <Field label="State" value={f.state_name} onChange={set('state_name')} error={errors.state_name} list="states" autoComplete="off" />
        <Field label="County" value={f.county_name} onChange={set('county_name')} error={errors.county_name} list="counties" hint="A new county is created if it does not exist yet." autoComplete="off" />
        <datalist id="states">{[...new Set((regions || []).map((r) => r.state_name))].map((s) => <option key={s} value={s} />)}</datalist>
        <datalist id="counties">{(regions || []).map((r) => <option key={r.county_name} value={r.county_name} />)}</datalist>
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add cooperative'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Drawer>
  )
}

function ResetPassword({ account, onClose }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(ev) {
    ev.preventDefault()
    if (password.length < 10) return setError('Use at least 10 characters.')
    setBusy(true); setError('')
    try { await api.resetPassword(account.user_id, password); toast(`Password changed for ${account.full_name}.`); onClose() } catch (err) { setError(apiErrors(err).fields.password || err.message) }
    setBusy(false)
  }
  return (
    <Drawer title="Set a new password" subtitle={`${account.full_name} · ${account.email}`} onClose={onClose}>
      <form onSubmit={save} noValidate className="grid gap-5" aria-label="Set a new password">
        <Field label="New password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} error={error} hint={`${PASSWORD_HINT} Tell them in person.`} autoComplete="off" />
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Drawer>
  )
}

export default function Accounts() {
  const { user } = useAuth()
  const toast = useToast()
  const users = useLoad(() => api.adminUsers(), [])
  const coops = useLoad(() => api.adminCooperatives(), [])
  const [panel, setPanel] = useState(null)
  const [pageError, setPageError] = useState('')

  async function toggle(a) {
    setPageError('')
    try { await api.setAccountActive(a.user_id, !a.is_active); toast(a.is_active ? `${a.full_name} can no longer sign in.` : `${a.full_name} can sign in again.`); users.reload() } catch (e) { setPageError(e.message) }
  }

  const columns = [
    { key: 'full_name', label: 'Name', render: (r) => <span className="font-semibold">{r.full_name}</span> },
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Role', render: (r) => ROLE[r.role] },
    { key: 'cooperative_name', label: 'Cooperative', render: (r) => r.cooperative_name || '–' },
    { key: 'is_active', label: 'Status', render: (r) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.is_active ? 'bg-ok-soft text-ok' : 'bg-gold-soft text-warn'}`}>{r.is_active ? 'Can sign in' : r.role === 'BUYER' ? 'Waiting or switched off' : 'Switched off'}</span> },
    { key: 'actions', label: 'Actions', render: (r) => (
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-quiet px-3 py-1" onClick={() => setPanel({ reset: r })}>New password<span className="sr-only"> for {r.full_name}</span></button>
        {r.user_id !== user.user_id && <button type="button" className="btn-quiet px-3 py-1" onClick={() => toggle(r)}>{r.is_active ? 'Switch off' : 'Switch on'}<span className="sr-only"> {r.full_name}</span></button>}
      </div>) },
  ]
  const coopCols = [
    { key: 'name', label: 'Cooperative', render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: 'county_name', label: 'County', render: (r) => `${r.county_name}, ${r.state_name}` },
    { key: 'operators', label: 'Operators', align: 'right' },
    { key: 'farmers', label: 'Farmers', align: 'right' },
  ]

  return (
    <>
      <PageHeader title="Accounts" actions={<div className="flex gap-2"><button type="button" className="btn-quiet" onClick={() => setPanel({ coop: true })}>Add cooperative</button><button type="button" className="btn-primary" onClick={() => setPanel({ account: true })}>Add staff account</button></div>}>
        Create operators and administrators, add cooperatives, switch accounts off, and set a new password for someone who is locked out. Buyers ask for access themselves; approve them under Access requests.
      </PageHeader>
      <Notice>{pageError || users.error || coops.error}</Notice>

      <h2 className="section-title mb-3">Cooperatives</h2>
      <DataTable caption="Cooperatives" columns={coopCols} rows={coops.data || []} rowKey={(r) => r.cooperative_id} empty="No cooperatives yet." />

      <h2 className="section-title mb-3 mt-10">People</h2>
      {users.loading && !users.data ? <p className="text-muted">Loading…</p> : <DataTable caption="Accounts" columns={columns} rows={users.data || []} rowKey={(r) => r.user_id} empty="No accounts." />}

      {panel?.account && <NewAccount coops={coops.data} onClose={() => setPanel(null)} onDone={() => { users.reload() }} />}
      {panel?.coop && <NewCooperative onClose={() => setPanel(null)} onDone={() => { coops.reload() }} />}
      {panel?.reset && <ResetPassword account={panel.reset} onClose={() => setPanel(null)} />}
    </>
  )
}
