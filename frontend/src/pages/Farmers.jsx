import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import FarmerProfile from '../components/FarmerProfile'
import ImportFarmers from '../components/ImportFarmers'
import Notice from '../components/Notice'
import { useToast } from '../components/Toast'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import { useDebounced, useLoad } from '../hooks/useLoad'
import { apiErrors, downloadCsv, PHONE } from '../utils'

const LANG = { en: 'English', ar: 'Arabic' }
const BLANK = { full_name: '', phone_number: '+211', preferred_language: 'en', cooperative_id: '', contact_channel: 'SMS', consent: false, consent_at: null, weekly_prices: false }

export default function Farmers() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const [params, setParams] = useSearchParams()
  const [term, setTerm] = useState('')
  const [viewing, setViewing] = useState(null)
  const search = useDebounced(term)
  const { data: rows, error, loading, reload } = useLoad(() => api.farmers({ search }), [search])
  const { data: coops } = useLoad(() => (admin ? api.cooperatives() : Promise.resolve([])), [admin])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)

  // A link such as /app/farmers?farmer=3 (from the search palette) opens that farmer's profile.
  const wanted = Number(params.get('farmer')) || null
  useEffect(() => {
    if (wanted && rows) { const f = rows.find((r) => r.farmer_id === wanted); if (f) setViewing(f) }
  }, [wanted, rows])
  const closeProfile = () => { setViewing(null); if (params.get('farmer')) { params.delete('farmer'); setParams(params, { replace: true }) } }

  const open = (f = {}) => { setForm({ ...BLANK, ...f }); setErrors({}); setFormError(''); setPageError('') }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function check() {
    const e = {}, name = form.full_name.trim()
    if (!name) e.full_name = 'Enter the farmer’s full name.'
    else if (name.length < 2 || name.length > 100) e.full_name = 'Use between 2 and 100 characters.'
    if (!PHONE.test(form.phone_number.trim())) e.phone_number = 'Use +211 followed by 9 digits, with no spaces.'
    if (admin && !form.farmer_id && !form.cooperative_id) e.cooperative_id = 'Choose a cooperative.'
    return e
  }

  async function save(ev) {
    ev.preventDefault()
    const e = check()
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const body = { full_name: form.full_name.trim(), phone_number: form.phone_number.trim(), preferred_language: form.preferred_language, contact_channel: form.contact_channel, weekly_prices: form.weekly_prices, ...(form.consent ? { consent: true } : {}) }
      if (form.farmer_id) await api.updateFarmer(form.farmer_id, body)
      else await api.createFarmer({ ...body, ...(admin ? { cooperative_id: Number(form.cooperative_id) } : {}) })
      toast(form.farmer_id ? 'Farmer updated.' : 'Farmer registered.')
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  async function remove(row) {
    if (!window.confirm(`Delete ${row.full_name}? This cannot be undone.`)) return setPageError('')
    try { await api.deleteFarmer(row.farmer_id); toast(`${row.full_name} deleted.`); reload() } catch (err) { setPageError(err.message) }
  }

  const columns = [
    { key: 'full_name', label: 'Name', render: (r) => <span><button type="button" className="rounded font-semibold text-river underline decoration-river/30 underline-offset-4 hover:decoration-river" onClick={() => setViewing(r)}>{r.full_name}</button>{r.contact_channel === 'CALL' && <span className="ml-2 rounded-full bg-river-soft px-2 py-0.5 text-xs font-semibold text-river" title="Alerts for this farmer go on the call list, not by text.">Calls</span>}{!r.consent_at && <span className="ml-2 rounded-full bg-ground px-2 py-0.5 text-xs font-semibold text-muted" title="No record that this farmer agreed to receive messages.">Consent not recorded</span>}{r.sms_opted_out && <span className="ml-2 rounded-full bg-gold-soft px-2 py-0.5 text-xs font-semibold text-warn" title="This farmer texted STOP. No SMS is sent to them until they text START.">Texts stopped</span>}</span> },
    { key: 'phone_number', label: 'Phone' },
    { key: 'preferred_language', label: 'Language', render: (r) => LANG[r.preferred_language] || r.preferred_language },
    { key: 'county_name', label: 'County' },
    ...(admin ? [{ key: 'cooperative_name', label: 'Cooperative' }] : []),
    { key: 'node_count', label: 'Nodes', align: 'right' },
    { key: 'actions', label: 'Actions', render: (r) => (
      <div className="flex gap-2">
        <button type="button" className="btn-quiet px-3 py-1" onClick={() => open({ farmer_id: r.farmer_id, full_name: r.full_name, phone_number: r.phone_number, preferred_language: r.preferred_language, contact_channel: r.contact_channel || 'SMS', consent_at: r.consent_at, weekly_prices: !!r.weekly_prices })}>Edit<span className="sr-only"> {r.full_name}</span></button>
        <button type="button" className="btn-quiet px-3 py-1 text-critical" onClick={() => remove(r)}>Delete<span className="sr-only"> {r.full_name}</span></button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Farmers" actions={<div className="flex gap-2"><button type="button" className="btn-quiet" onClick={() => setImporting(true)}>Import from CSV</button><button type="button" className="btn-primary" onClick={() => open()}>Register farmer</button></div>}>
        Farmers in your cooperative. They receive alerts by SMS and never sign in.
      </PageHeader>
      <Notice>{pageError || error}</Notice>

      {importing && <ImportFarmers admin={admin} coops={coops || []} onClose={() => setImporting(false)} onDone={reload} />}

      {viewing && !form && <FarmerProfile farmer={viewing} onClose={closeProfile} onEdit={(f) => { setViewing(null); open({ farmer_id: f.farmer_id, full_name: f.full_name, phone_number: f.phone_number, preferred_language: f.preferred_language, contact_channel: f.contact_channel || 'SMS', consent_at: f.consent_at, weekly_prices: !!f.weekly_prices }) }} />}

      {form && (
        <Drawer title={form.farmer_id ? 'Edit farmer' : 'Register a farmer'} subtitle="Farmers receive alerts by SMS and never sign in." onClose={() => setForm(null)}>
        <form onSubmit={save} noValidate className="grid gap-5" aria-label={form.farmer_id ? 'Edit farmer' : 'Register farmer'}>
          {formError && <Notice>{formError}</Notice>}
          <Field label="Full name" name="full_name" value={form.full_name} onChange={set('full_name')} error={errors.full_name} autoComplete="off" />
          <Field label="Phone number" name="phone_number" value={form.phone_number} onChange={set('phone_number')} error={errors.phone_number} hint="Format: +211 followed by 9 digits." inputMode="tel" autoComplete="off" />
          <Field label="Message language" error={errors.preferred_language}>
            {(p) => <select {...p} value={form.preferred_language} onChange={set('preferred_language')}>{Object.entries(LANG).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          </Field>
          <Field label="How should alerts reach this farmer?" error={errors.contact_channel} hint="Choose Phone call for a farmer who cannot read text messages. Alerts then appear on the call list.">
            {(p) => <select {...p} value={form.contact_channel} onChange={set('contact_channel')}><option value="SMS">Text message</option><option value="CALL">Phone call</option></select>}
          </Field>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={form.weekly_prices} onChange={(e) => setForm({ ...form, weekly_prices: e.target.checked })} /><span><span className="font-semibold">Send a weekly price text</span><br /><span className="text-muted">One short text a week with the latest local prices.</span></span></label>
          {form.consent_at ? <p className="rounded-lg bg-ground px-3 py-2 text-sm text-muted">Consent to receive messages is on record.</p> : (
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} /><span><span className="font-semibold">This farmer agreed to receive messages</span><br /><span className="text-muted">Tick this only if the farmer told you so. It is recorded with today’s date.</span></span></label>
          )}
          {admin && !form.farmer_id && (
            <Field label="Cooperative" error={errors.cooperative_id}>
              {(p) => <select {...p} value={form.cooperative_id} onChange={set('cooperative_id')}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}
            </Field>
          )}
          <div className="flex gap-3">
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : form.farmer_id ? 'Save changes' : 'Register farmer'}</button>
            <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
        </Drawer>
      )}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm">
          <Field label="Search by name or phone" type="search" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" />
        </div>
        <button type="button" className="btn-quiet" disabled={!rows || !rows.length}
          onClick={() => downloadCsv('kilimosmart-farmers.csv', [
            { label: 'Name', key: 'full_name' }, { label: 'Phone', key: 'phone_number' }, { label: 'Language', key: 'preferred_language' },
            { label: 'County', key: 'county_name' }, { label: 'Cooperative', key: 'cooperative_name' }, { label: 'Nodes', key: 'node_count' },
          ], rows)}>Export CSV</button>
      </div>
      {loading && !rows ? <p className="text-muted">Loading…</p> : (
        <DataTable caption="Registered farmers" columns={columns} rows={rows || []} rowKey={(r) => r.farmer_id}
          empty={search ? 'No farmers match your search.' : 'No farmers registered yet.'} />
      )}
    </>
  )
}
