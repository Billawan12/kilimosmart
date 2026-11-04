import { useState } from 'react'
import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, kg } from '../utils'
import Field from './Field'
import Notice from './Notice'
import { useToast } from './Toast'

/** A buyer saves "tell me when this crop is listed". The email arrives when a cooperative posts matching stock. */
export default function SavedAlerts({ crops, regions }) {
  const toast = useToast()
  const { data: watches, error, reload } = useLoad(() => api.watches(), [])
  const [f, setF] = useState({ crop_code: '', county_name: '', min_volume_kg: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (!f.crop_code) e.crop_code = 'Choose a crop.'
    const v = Number(f.min_volume_kg)
    if (!f.min_volume_kg || Number.isNaN(v) || v <= 0) e.min_volume_kg = 'Enter an amount in kilograms.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.saveWatch({ crop_code: f.crop_code, min_volume_kg: v, ...(f.county_name ? { county_name: f.county_name } : {}) })
      toast('Saved. We will email you when matching stock is listed.')
      setF({ crop_code: '', county_name: '', min_volume_kg: '' }); reload()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }
  async function remove(w) {
    try { await api.deleteWatch(w.watch_id); toast('Saved alert removed.'); reload() } catch (err) { toast(err.message, 'error') }
  }

  return (
    <section aria-labelledby="saved-alerts" className="panel mb-8 p-5">
      <h2 id="saved-alerts" className="section-title">Saved alerts</h2>
      <p className="mt-1 text-sm text-muted">Tell us what you need and we email you when a cooperative lists it. At most one email a day for each alert.</p>
      <Notice>{error}</Notice>
      {watches && watches.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {watches.map((w) => (
            <li key={w.watch_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span><span className="font-semibold">{w.crop_name}</span> · at least {kg(w.min_volume_kg)} · {w.county_name || 'any county'}</span>
              <button type="button" className="btn-quiet px-3 py-1" onClick={() => remove(w)}>Remove<span className="sr-only"> alert for {w.crop_name}</span></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={save} noValidate className="mt-5 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]" aria-label="Save an alert">
        {formError && <div className="sm:col-span-2 lg:col-span-4"><Notice>{formError}</Notice></div>}
        <Field label="Crop" error={errors.crop_code}>
          {(p) => <select {...p} value={f.crop_code} onChange={set('crop_code')}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
        </Field>
        <Field label="County" error={errors.county_name}>
          {(p) => <select {...p} value={f.county_name} onChange={set('county_name')}><option value="">Any county</option>{(regions || []).map((r) => <option key={r.county_name} value={r.county_name}>{r.county_name}</option>)}</select>}
        </Field>
        <Field label="At least (kg)" value={f.min_volume_kg} onChange={set('min_volume_kg')} error={errors.min_volume_kg} inputMode="decimal" autoComplete="off" />
        <button type="submit" className="btn-primary sm:mt-[1.65rem]" disabled={busy}>{busy ? 'Saving…' : 'Save alert'}</button>
      </form>
    </section>
  )
}
