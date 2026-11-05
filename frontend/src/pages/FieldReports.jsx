import { useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import { useToast } from '../components/Toast'
import { useLoad } from '../hooks/useLoad'
import { ago, apiErrors } from '../utils'

const STATES = { DRY: 'Dry', OK: 'Fine', WET: 'Wet' }
const EMPTY = { farmer_id: '', soil_state: '', moisture_percentage: '', note: '' }

function Seen({ r }) {
  const has = r.moisture_percentage !== null && r.moisture_percentage !== undefined
  return <span className="font-semibold">{r.soil_state && <span>{STATES[r.soil_state]}</span>}{r.soil_state && has && ' · '}{has && <span>{`${r.moisture_percentage}%`}</span>}</span>
}

function Compare({ r }) {
  if (!r.node) return <span className="text-muted">No node reading within 6 hours</span>
  const hasNumber = r.moisture_percentage !== null && r.moisture_percentage !== undefined
  return (
    <span>
      {r.node.minutes_apart < 2 ? `Node ${r.node.node_moisture}% at the same time` : `Node ${r.node.node_moisture}% ${r.node.minutes_apart} minutes apart`}
      {hasNumber && <span className="text-muted">{` (farmer ${r.difference > 0 ? '+' : ''}${r.difference} points)`}</span>}
    </span>
  )
}

export default function FieldReports() {
  const toast = useToast()
  const { data, error, loading, reload } = useLoad(() => api.fieldReports(), [])
  const { data: farmers } = useLoad(() => api.farmers({ limit: 200 }), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const rows = data?.reports || []
  const sum = data?.summary

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (!form.farmer_id) e.farmer_id = 'Choose the farmer.'
    const n = form.moisture_percentage === '' ? null : Number(form.moisture_percentage)
    if (!form.soil_state && n === null) e.soil_state = 'Choose dry, fine or wet, or enter a moisture number.'
    if (n !== null && !(n >= 0 && n <= 100)) e.moisture_percentage = 'Use a number from 0 to 100.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const r = await api.createFieldReport({ farmer_id: Number(form.farmer_id), soil_state: form.soil_state || null, moisture_percentage: n, note: form.note.trim() })
      toast(r.needs_attention ? 'Report saved. It is below the alert level, so it is marked for follow-up.' : 'Report saved.')
      setForm(null); reload()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  return (
    <>
      <PageHeader title="Field reports" actions={<button type="button" className="btn-primary" onClick={() => { setForm(EMPTY); setErrors({}); setFormError('') }}>Record a report</button>}>
        What farmers and staff saw in the soil. A report never sends an alert by itself: it is for your cooperative to follow up, and it is compared with the nearest node reading so you can see how well the two agree.
      </PageHeader>
      <Notice>{error}</Notice>

      {sum && (
        <StatStrip items={[
          { label: 'Reports', value: sum.reports },
          { label: 'Need follow-up', value: sum.needing_attention, note: 'Dry, or below the alert level' },
          { label: 'Compared with a node', value: sum.compared },
          { label: 'Average difference', value: sum.mean_absolute_difference === null ? '–' : `${sum.mean_absolute_difference} points`, note: sum.compared ? 'Farmer number against node number' : 'Needs a moisture number and a nearby reading' },
        ]} />
      )}

      <p className="mt-4 rounded-lg bg-ground px-4 py-3 text-sm text-muted">
        Farmers can report by text: <span className="font-semibold text-ink" translate="no" dir="ltr">SOIL DRY</span>, <span className="font-semibold text-ink" translate="no" dir="ltr">SOIL WET</span>, <span className="font-semibold text-ink" translate="no" dir="ltr">SOIL FINE</span> or <span className="font-semibold text-ink" translate="no" dir="ltr">SOIL 18</span> for a handheld moisture number. Arabic works too.
      </p>

      {form && (
        <Drawer title="Record a field report" subtitle="What you or the farmer saw in the soil." onClose={() => setForm(null)}>
          <form onSubmit={save} noValidate className="grid gap-5" aria-label="Record a field report">
            {formError && <Notice>{formError}</Notice>}
            <Field label="Farmer" error={errors.farmer_id}>
              {(p) => <select {...p} value={form.farmer_id} onChange={(e) => setForm({ ...form, farmer_id: e.target.value })}><option value="">Choose…</option>{(farmers || []).map((f) => <option key={f.farmer_id} value={f.farmer_id}>{f.full_name}</option>)}</select>}
            </Field>
            <fieldset>
              <legend className="mb-1 block text-sm font-semibold">How does the soil look?</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Soil state">
                {Object.entries(STATES).map(([k, v]) => (
                  <label key={k} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold ${form.soil_state === k ? 'border-river bg-river-soft text-river' : 'border-line bg-surface'}`}>
                    <input type="radio" name="soil_state" className="sr-only" checked={form.soil_state === k} onChange={() => setForm({ ...form, soil_state: k })} />{v}
                  </label>
                ))}
                {form.soil_state && <button type="button" className="btn-quiet px-3 py-2" onClick={() => setForm({ ...form, soil_state: '' })}>Clear</button>}
              </div>
              {errors.soil_state && <p className="mt-1 text-xs font-semibold text-critical">{errors.soil_state}</p>}
            </fieldset>
            <Field label="Moisture number (optional)" type="number" step="0.1" min="0" max="100" value={form.moisture_percentage} onChange={(e) => setForm({ ...form, moisture_percentage: e.target.value })} error={errors.moisture_percentage} hint="From a handheld probe, 0 to 100." inputMode="decimal" />
            <Field label="Note (optional)" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} error={errors.note} />
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save report'}</button>
              <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        </Drawer>
      )}

      <h2 className="section-title mt-8">Recent reports</h2>
      {loading && !data ? <p className="mt-3 text-muted">Loading…</p> : rows.length === 0 ? (
        <div className="panel mt-3 px-4 py-10 text-center text-sm text-muted">No reports yet. Record one, or ask a farmer to text SOIL DRY, SOIL WET or SOIL FINE.</div>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.report_id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p><span className="font-semibold">{r.farmer_name}</span> <span className="text-muted">saw:</span> <Seen r={r} /></p>
                <p className="text-sm text-muted"><Compare r={r} /></p>
                {r.note && <p className="mt-1 text-sm" translate="no">{r.note}</p>}
              </div>
              <div className="text-right text-sm">
                {r.needs_attention && <p className="mb-1 inline-block rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-semibold text-warn">Needs follow-up</p>}
                <p className="text-muted">{ago(r.recorded_at)}</p>
                <p className="text-muted">{r.source === 'SMS' ? 'Sent by text' : 'Recorded by staff'}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && <p className="mt-3 text-sm text-muted">{`${rows.length} ${rows.length === 1 ? 'report' : 'reports'} shown, newest first.`}</p>}
    </>
  )
}
