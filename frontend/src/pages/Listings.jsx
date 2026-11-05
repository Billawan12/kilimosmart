import { useState } from 'react'
import { api } from '../api/client'
import BroadcastDrawer from '../components/BroadcastDrawer'
import DataTable from '../components/DataTable'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import { useToast } from '../components/Toast'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, downloadCsv, kg, ssp, when } from '../utils'

const STATUSES = ['AVAILABLE', 'RESERVED', 'SOLD', 'WITHDRAWN']
const BLANK = { crop_code: '', volume_kg: '', asking_price_ssp_per_kg: '', farmer_id: '', cooperative_id: '' }

export default function Listings() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const { data: rows, error, loading, reload } = useLoad(() => api.listings(), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: farmers } = useLoad(() => api.farmers({ limit: 200 }), [])
  const { data: coops } = useLoad(() => (admin ? api.cooperatives() : Promise.resolve([])), [admin])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('ALL')
  const [q, setQ] = useState('')
  const [pricing, setPricing] = useState(false)

  const open = (f = {}) => { setForm({ ...BLANK, ...f }); setErrors({}); setFormError(''); setPageError('') }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const editing = form && form.listing_id
  const farmerChoices = (farmers || []).filter((f) => !admin || !form?.cooperative_id || f.cooperative_id === Number(form.cooperative_id))

  function check() {
    const e = {}, v = Number(form.volume_kg), p = Number(form.asking_price_ssp_per_kg)
    if (!editing && !form.crop_code) e.crop_code = 'Choose a crop.'
    if (form.volume_kg === '' || Number.isNaN(v)) e.volume_kg = 'Enter the volume in kilograms.'
    else if (v <= 0) e.volume_kg = 'Volume must be more than 0.'
    else if (v > 1000000) e.volume_kg = 'Volume must be 1,000,000 kg or less.'
    if (form.asking_price_ssp_per_kg === '' || Number.isNaN(p)) e.asking_price_ssp_per_kg = 'Enter the asking price per kilogram.'
    else if (p < 0) e.asking_price_ssp_per_kg = 'Price cannot be negative.'
    else if (p > 10000000) e.asking_price_ssp_per_kg = 'That price looks too high. Check for a typing error.'
    if (admin && !editing && !form.cooperative_id) e.cooperative_id = 'Choose a cooperative.'
    return e
  }

  async function save(ev) {
    ev.preventDefault()
    const e = check()
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const body = { volume_kg: Number(form.volume_kg), asking_price_ssp_per_kg: Number(form.asking_price_ssp_per_kg) }
      if (editing) await api.updateListing(form.listing_id, body)
      else await api.createListing({ ...body, crop_code: form.crop_code, ...(form.farmer_id ? { farmer_id: Number(form.farmer_id) } : {}), ...(admin ? { cooperative_id: Number(form.cooperative_id) } : {}) })
      toast(editing ? 'Listing updated.' : 'Listing posted.')
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  async function act(fn, success) { setPageError('')
    try { await fn(); toast(success); reload() } catch (err) { setPageError(err.message); reload() }
  }

  const all = rows || []
  const available = all.filter((r) => r.status === 'AVAILABLE')
  const avgPrice = available.length ? Math.round(available.reduce((t, r) => t + r.asking_price_ssp_per_kg * r.volume_kg, 0) / Math.max(1, available.reduce((t, r) => t + r.volume_kg, 0))) : null
  const needle = q.trim().toLowerCase()
  const shown = all.filter((r) => (status === 'ALL' || r.status === status) &&
    (!needle || [r.crop_name, r.county_name, r.farmer_name].some((x) => String(x || '').toLowerCase().includes(needle))))
  const exportCsv = () => downloadCsv('kilimosmart-listings.csv', [
    { label: 'Crop', key: 'crop_name' }, { label: 'County', key: 'county_name' }, { label: 'Farmer', value: (r) => r.farmer_name || 'Whole cooperative' },
    { label: 'Volume (kg)', key: 'volume_kg' }, { label: 'Price (SSP per kg)', key: 'asking_price_ssp_per_kg' }, { label: 'Status', key: 'status' }, { label: 'Posted', value: (r) => r.created_at },
  ], shown)
  const columns = [
    { key: 'crop_name', label: 'Crop', render: (r) => <span className="font-semibold">{r.crop_name}</span> },
    { key: 'county_name', label: 'County' },
    { key: 'farmer_name', label: 'Farmer', render: (r) => r.farmer_name || <span className="text-muted">Whole cooperative</span> },
    { key: 'volume_kg', label: 'Volume', align: 'right', render: (r) => kg(r.volume_kg) },
    { key: 'asking_price_ssp_per_kg', label: 'Price per kg', align: 'right', render: (r) => ssp(r.asking_price_ssp_per_kg) },
    { key: 'status', label: 'Status', render: (r) => (
      <select aria-label={`Status of ${r.crop_name} listing in ${r.county_name}`} className="input w-auto py-1" value={r.status} disabled={r.status === 'SOLD'}
        onChange={(e) => act(() => api.updateListing(r.listing_id, { status: e.target.value }), 'Status updated.')}>
        {STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
      </select>) },
    { key: 'created_at', label: 'Posted', render: (r) => when(r.created_at) },
    { key: 'actions', label: 'Actions', render: (r) => (
      <div className="flex gap-2">
        <button type="button" className="btn-quiet px-3 py-1" disabled={r.status === 'SOLD'} onClick={() => open({ listing_id: r.listing_id, crop_code: r.crop_code, volume_kg: String(r.volume_kg), asking_price_ssp_per_kg: String(r.asking_price_ssp_per_kg) })}>Edit<span className="sr-only"> {r.crop_name} listing in {r.county_name}</span></button>
        <button type="button" className="btn-quiet px-3 py-1 text-critical" onClick={() => window.confirm('Delete this listing?') && act(() => api.deleteListing(r.listing_id), 'Listing deleted.')}>Delete<span className="sr-only"> {r.crop_name} listing in {r.county_name}</span></button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Listings" actions={<div className="flex flex-wrap gap-2"><button type="button" className="btn-quiet" onClick={() => setPricing(true)}>Send weekly price text</button><button type="button" className="btn-primary" onClick={() => open()}>Post listing</button></div>}>
        Crops your cooperative offers to buyers. Buyers see crop, volume, price and county, never farmers’ phone numbers.
      </PageHeader>
      <Notice>{pageError || error}</Notice>

      {pricing && <BroadcastDrawer kind="prices" admin={admin} onClose={() => setPricing(false)} />}

      {form && (
        <Drawer title={editing ? 'Edit listing' : 'Post a listing'} subtitle="Buyers see the crop, volume, price and county. They never see a phone number." onClose={() => setForm(null)}>
        <form onSubmit={save} noValidate className="grid gap-5" aria-label={editing ? 'Edit listing' : 'Post listing'}>
          {formError && <Notice>{formError}</Notice>}
          <Field label="Crop" error={errors.crop_code}>
            {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')} disabled={editing}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
          </Field>
          {admin && !editing && (
            <Field label="Cooperative" error={errors.cooperative_id}>
              {(p) => <select {...p} value={form.cooperative_id} onChange={set('cooperative_id')}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}
            </Field>
          )}
          <Field label="Volume (kg)" name="volume_kg" value={form.volume_kg} onChange={set('volume_kg')} error={errors.volume_kg} inputMode="decimal" autoComplete="off" />
          <Field label="Asking price (SSP per kg)" name="asking_price_ssp_per_kg" value={form.asking_price_ssp_per_kg} onChange={set('asking_price_ssp_per_kg')} error={errors.asking_price_ssp_per_kg} inputMode="decimal" autoComplete="off" />
          {!editing && (
            <Field label="Farmer (optional)" error={errors.farmer_id} hint="Leave empty for the whole cooperative.">
              {(p) => <select {...p} value={form.farmer_id} onChange={set('farmer_id')}><option value="">Whole cooperative</option>{farmerChoices.map((f) => <option key={f.farmer_id} value={f.farmer_id}>{f.full_name}</option>)}</select>}
            </Field>
          )}
          <div className="flex gap-3">
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Post listing'}</button>
            <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
        </Drawer>
      )}

      {loading && !rows ? <p className="text-muted">Loading…</p> : (
        <>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[['Available now', kg(available.reduce((t, r) => t + r.volume_kg, 0))], ['Open offers', available.length], ['Average asking price', avgPrice === null ? '–' : ssp(avgPrice)], ['All listings', all.length]].map(([l, v]) => (
            <div key={l} className="panel px-4 py-3"><p className="text-[13px] text-muted">{l}</p><p className="mt-0.5 font-display text-xl font-bold">{v}</p></div>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            {['ALL', ...STATUSES].map((s2) => (
              <button key={s2} type="button" aria-pressed={status === s2} onClick={() => setStatus(s2)}
                className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${status === s2 ? 'border-night bg-night text-white' : 'border-line bg-surface text-ink hover:border-ink/40'}`}>
                {s2 === 'ALL' ? 'All' : s2[0] + s2.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search crop, county or farmer" aria-label="Search listings" className="input min-w-0 flex-1 sm:max-w-xs" />
          <button type="button" className="btn-quiet ml-auto" onClick={exportCsv} disabled={!shown.length}>Export CSV</button>
        </div>
        <DataTable caption="Listings" columns={columns} rows={shown} rowKey={(r) => r.listing_id} empty={all.length ? 'No listings match this filter.' : 'No listings posted yet.'} summary={rows && `Available now: ${kg(available.reduce((s, r) => s + r.volume_kg, 0))}`}
          footer={rows && rows.length > 0 && <tr><td className="px-4 py-3" colSpan={3}>Available now</td><td className="px-4 py-3 text-right">{kg(available.reduce((s, r) => s + r.volume_kg, 0))}</td><td colSpan={4} /></tr>} />
        </>
      )}
    </>
  )
}
