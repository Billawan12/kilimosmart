import { useState } from 'react'
import { api } from '../api/client'
import BroadcastDrawer from '../components/BroadcastDrawer'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { ago, apiErrors, kg, plural, ssp } from '../utils'

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const inDays = (n) => new Date(Date.now() - new Date().getTimezoneOffset() * 60000 + n * 864e5).toISOString().slice(0, 10)
const EMPTY = { crop_code: '', county_name: '', volume_kg: '', max_price_ssp_per_kg: '', needed_by: inDays(14), note: '' }

function daysLeft(date) {
  const d = Math.round((new Date(date + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5)
  return d < 0 ? 'Date passed' : d === 0 ? 'Needed today' : d === 1 ? 'Needed tomorrow' : `Needed in ${d} days`
}

function Match({ r }) {
  const have = r.my_matching_volume_kg
  if (have === undefined) return null
  const full = have >= r.volume_kg
  const tone = have === 0 ? 'bg-ground text-muted' : full ? 'bg-ok-soft text-ok' : 'bg-gold-soft text-warn'
  return (
    <p className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${tone}`}>
      {have === 0 ? 'Your cooperative has none of this crop on offer here.' : full ? `You can fill this: ${kg(have)} on offer.` : `You can fill part of it: ${kg(have)} on offer.`}
    </p>
  )
}

export default function Wanted() {
  const { user } = useAuth()
  const buyer = user.role === 'BUYER'
  const operator = user.role === 'OPERATOR'
  const toast = useToast()
  const { data: rows, error, loading, reload } = useLoad(() => api.buyerRequests(), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: regions } = useLoad(() => api.regions(), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [onlyMine, setOnlyMine] = useState(false)
  const [telling, setTelling] = useState(null)
  const all = rows || []
  const open = all.filter((r) => r.status === 'OPEN')
  const shown = operator && onlyMine ? all.filter((r) => r.my_matching_volume_kg > 0) : all
  const fillable = operator ? open.filter((r) => r.my_matching_volume_kg >= r.volume_kg).length : 0
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const counties = [...new Set((regions || []).map((x) => x.county_name))]

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (!form.crop_code) e.crop_code = 'Choose a crop.'
    const vol = Number(form.volume_kg)
    if (!form.volume_kg || !(vol > 0)) e.volume_kg = 'Enter how many kilograms you need.'
    else if (vol > 1000000) e.volume_kg = 'Use 1,000,000 kg or less.'
    if (form.max_price_ssp_per_kg !== '' && !(Number(form.max_price_ssp_per_kg) > 0)) e.max_price_ssp_per_kg = 'Enter a price above zero, or leave it empty.'
    if (!form.needed_by) e.needed_by = 'Choose a date.'
    else if (form.needed_by < today()) e.needed_by = 'Choose today or a later date.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.postBuyerRequest({
        crop_code: form.crop_code, county_name: form.county_name || null, volume_kg: vol,
        max_price_ssp_per_kg: form.max_price_ssp_per_kg === '' ? null : Number(form.max_price_ssp_per_kg),
        needed_by: form.needed_by, note: form.note,
      })
      toast('Your request is on the board.')
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err); setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  async function setStatus(r, status) {
    try { await api.updateBuyerRequest(r.request_id, status); toast(status === 'CLOSED' ? 'Request closed.' : 'Request reopened.'); reload() } catch (e) { toast(e.message, 'error') }
  }

  const mailto = (r) => `mailto:${r.buyer_email}?subject=${encodeURIComponent(`About your request for ${r.crop_name} on KilimoSmart`)}&body=${encodeURIComponent(`Hello ${r.buyer_name},\n\nWe saw your request for ${kg(r.volume_kg)} of ${r.crop_name}.\n\n`)}`

  return (
    <>
      <PageHeader title="Wanted board"
        actions={buyer && <button type="button" className="btn-primary" onClick={() => { setForm({ ...EMPTY }); setErrors({}); setFormError('') }}>Post a request</button>}>
        {buyer ? 'Tell cooperatives what you are looking for. They see your request beside their own stock and reply to you by email.' : 'What buyers are looking for. Your own stock is shown against each request, so a good match is easy to spot.'}
      </PageHeader>
      <Notice>{error}</Notice>

      {!buyer && rows && (
        <div className="mb-6 space-y-4">
          <StatStrip label="Wanted board summary" items={[
            { label: 'Open requests', value: open.length },
            { label: 'Kilograms wanted', value: open.reduce((s, r) => s + r.volume_kg, 0).toLocaleString('en-US') },
            ...(operator ? [{ label: 'You can fill in full', value: fillable, note: fillable ? 'Your stock covers the whole request' : 'No request is fully covered yet' }] : []),
          ]} />
          {operator && (
            <label className="inline-flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              Show only requests my stock can help with
            </label>
          )}
        </div>
      )}

      {loading && !rows ? <p className="text-muted">Loading…</p> : shown.length === 0 ? (
        <p className="panel px-5 py-10 text-center text-muted">
          {buyer ? 'You have no requests yet. Choose “Post a request” to say what you need.' : onlyMine ? 'No request matches your stock right now.' : 'No buyer has posted a request yet.'}
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.map((r) => (
            <li key={r.request_id} className={`panel flex flex-col p-5 ${r.status === 'CLOSED' ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-xl font-bold leading-snug">{kg(r.volume_kg)} of {r.crop_name}</p>
                  <p className="text-sm text-muted">{r.county_name ? `Delivered in ${r.county_name}` : 'Any county'} · {ago(r.created_at)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.status === 'OPEN' ? 'bg-gold-soft text-warn' : 'bg-ground text-muted'}`}>{r.status === 'OPEN' ? daysLeft(r.needed_by) : 'Closed'}</span>
              </div>
              <p className="mt-3 text-sm">{r.max_price_ssp_per_kg ? <>Will pay up to <span className="font-semibold">{ssp(r.max_price_ssp_per_kg)}</span> per kg</> : 'No price limit given'} · needed by {r.needed_by}</p>
              {r.note && <blockquote className="mt-3 whitespace-pre-line rounded-lg bg-ground px-4 py-3 text-sm">{r.note}</blockquote>}
              {operator && r.status === 'OPEN' && <Match r={r} />}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                {buyer ? (
                  <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => setStatus(r, r.status === 'OPEN' ? 'CLOSED' : 'OPEN')}>{r.status === 'OPEN' ? 'Close request' : 'Reopen'}</button>
                ) : (
                  <>
                    <a className="btn-primary px-3 py-1.5" href={mailto(r)}>Reply by email<span className="sr-only"> to {r.buyer_name}</span></a>
                    {r.status === 'OPEN' && <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => setTelling(r)}>Tell farmers<span className="sr-only">{` about the ${r.crop_name} request`}</span></button>}
                    <span className="text-sm text-muted">{r.buyer_name} · {r.buyer_email}</span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {buyer && rows && <p className="mt-4 text-sm text-muted">{`${plural(open.length, 'open request', 'open requests')} of 5 allowed.`}</p>}

      {telling && <BroadcastDrawer kind="demand" request={telling} admin={user.role === 'ADMIN'} onClose={() => setTelling(null)} />}

      {form && (
        <Drawer title="Post a request" subtitle="Cooperatives see the crop, amount, county and your name and email. They reply by email." onClose={() => setForm(null)}>
          <form onSubmit={save} noValidate className="grid gap-5" aria-label="Post a request">
            {formError && <Notice>{formError}</Notice>}
            <Field label="Crop" error={errors.crop_code}>
              {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
            </Field>
            <Field label="County for delivery" error={errors.county_name} hint="Leave on “Any county” if the location does not matter.">
              {(p) => <select {...p} value={form.county_name} onChange={set('county_name')}><option value="">Any county</option>{counties.map((c) => <option key={c} value={c}>{c}</option>)}</select>}
            </Field>
            <Field label="Amount you need (kg)" type="number" inputMode="decimal" min="1" value={form.volume_kg} onChange={set('volume_kg')} error={errors.volume_kg} />
            <Field label="Highest price you will pay per kg (SSP)" type="number" inputMode="decimal" min="0" value={form.max_price_ssp_per_kg} onChange={set('max_price_ssp_per_kg')} error={errors.max_price_ssp_per_kg} hint="Optional." />
            <Field label="Needed by" type="date" min={today()} value={form.needed_by} onChange={set('needed_by')} error={errors.needed_by} />
            <Field label="Note for cooperatives" error={errors.note} hint="Optional. Up to 200 characters.">
              {(p) => <textarea {...p} rows={3} maxLength={200} value={form.note} onChange={set('note')} />}
            </Field>
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Posting…' : 'Post request'}</button>
              <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        </Drawer>
      )}
    </>
  )
}
