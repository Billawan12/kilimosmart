import { useState } from 'react'
import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { apiErrors } from '../utils'
import Field from './Field'
import Notice from './Notice'
import { useToast } from './Toast'

const BLANK = { crop_code: '', stage_name: '', from_day: '', to_day: '', source_note: '' }

/** Admin only: name the growth stages of a crop (days after planting) and give a rule a different limit in a stage. */
export default function StagesPanel({ rules, crops }) {
  const toast = useToast()
  const { data, error, reload } = useLoad(() => api.stages(), [])
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState('')
  const [ov, setOv] = useState({})
  const stages = data?.stages || [], overrides = data?.overrides || []
  const moistureRules = (rules || []).filter((r) => r.metric === 'SOIL_MOISTURE' && r.is_active)

  async function add(ev) {
    ev.preventDefault()
    const e = {}, a = Number(form.from_day), b = Number(form.to_day)
    if (!form.crop_code) e.crop_code = 'Choose a crop.'
    if (form.stage_name.trim().length < 2) e.stage_name = 'Name the stage, for example Flowering.'
    if (form.from_day === '' || !(a >= 0)) e.from_day = 'Enter the first day.'
    if (form.to_day === '' || !(b >= 0)) e.to_day = 'Enter the last day.'
    else if (b < a) e.to_day = 'The last day cannot come before the first.'
    setErrors(e); setMsg('')
    if (Object.keys(e).length) return
    try { await api.createStage({ ...form, stage_name: form.stage_name.trim(), from_day: a, to_day: b, source_note: form.source_note.trim() }); toast('Stage added.'); setForm(BLANK); reload() } catch (x) { const r = apiErrors(x); setErrors(r.fields); setMsg(r.message) }
  }
  const run = (fn, ok) => async () => { setMsg(''); try { await fn(); if (ok) toast(ok); reload() } catch (x) { setMsg(x.message) } }
  async function setLimit(rule, stage) {
    const v = Number(ov[`${rule.rule_id}-${stage.stage_id}`])
    if (ov[`${rule.rule_id}-${stage.stage_id}`] === undefined || ov[`${rule.rule_id}-${stage.stage_id}`] === '' || Number.isNaN(v) || v < 0 || v > 100) return setMsg('Enter a limit from 0 to 100.')
    run(() => api.setOverride({ rule_id: rule.rule_id, stage_id: stage.stage_id, threshold: v }), 'Limit saved for this stage.')()
  }

  return (
    <section className="mt-12" aria-labelledby="stages-h">
      <h2 id="stages-h" className="section-title">Growth stages</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">A crop needs different amounts of water as it grows. Name the stages as days after planting, then give a moisture rule a different limit for a stage. Nothing here is pre-filled: use figures from your extension officer, and record where they came from. A stage only applies to farmers who have a planting date.</p>
      <Notice>{msg || error}</Notice>
      <form onSubmit={add} noValidate className="panel mt-4 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Add a growth stage">
        <Field label="Crop" error={errors.crop_code}>{(p) => <select {...p} value={form.crop_code} onChange={(e) => setForm({ ...form, crop_code: e.target.value })}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}</Field>
        <Field label="Stage name" value={form.stage_name} maxLength={40} onChange={(e) => setForm({ ...form, stage_name: e.target.value })} error={errors.stage_name} />
        <Field label="From day" type="number" min="0" max="400" value={form.from_day} onChange={(e) => setForm({ ...form, from_day: e.target.value })} error={errors.from_day} />
        <Field label="To day" type="number" min="0" max="400" value={form.to_day} onChange={(e) => setForm({ ...form, to_day: e.target.value })} error={errors.to_day} />
        <Field label="Where the figures come from" value={form.source_note} maxLength={300} onChange={(e) => setForm({ ...form, source_note: e.target.value })} error={errors.source_note} />
        <div className="sm:col-span-2 lg:col-span-5"><button type="submit" className="btn-primary">Add stage</button></div>
      </form>
      {stages.length === 0 ? <p className="panel mt-4 px-4 py-8 text-center text-sm text-muted">No growth stages yet. Until you add some, every rule uses one limit for the whole season.</p> : (
        <ul className="mt-4 space-y-4">
          {stages.map((s) => (
            <li key={s.stage_id} className="panel p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p><span className="font-semibold">{s.crop_name}: {s.stage_name}</span> <span className="text-muted">{`days ${s.from_day} to ${s.to_day}`}</span></p>
                <button type="button" className="btn-quiet px-3 py-1" onClick={() => window.confirm(`Delete the ${s.stage_name} stage?`) && run(() => api.deleteStage(s.stage_id), 'Stage deleted.')()}>Delete<span className="sr-only"> {s.stage_name}</span></button>
              </div>
              {s.source_note && <p className="text-sm text-muted">{`Source: ${s.source_note}`}</p>}
              <ul className="mt-3 space-y-2">
                {moistureRules.filter((r) => r.crop_code === s.crop_code).map((r) => {
                  const cur = overrides.find((o) => o.rule_id === r.rule_id && o.stage_id === s.stage_id)
                  const k = `${r.rule_id}-${s.stage_id}`
                  return (
                    <li key={r.rule_id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 basis-56">{`${r.severity.charAt(0) + r.severity.slice(1).toLowerCase()} moisture rule, normally ${r.threshold}%`}{cur && <span className="font-semibold">{` · in this stage ${cur.threshold}%`}</span>}</span>
                      <input type="number" min="0" max="100" step="any" aria-label={`Limit for the ${r.severity.toLowerCase()} rule in ${s.stage_name}`} className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5" value={ov[k] ?? ''} onChange={(e) => setOv({ ...ov, [k]: e.target.value })} />
                      <button type="button" className="btn-quiet px-3 py-1" onClick={() => setLimit(r, s)}>Set</button>
                      {cur && <button type="button" className="btn-quiet px-3 py-1" onClick={run(() => api.clearOverride(r.rule_id, s.stage_id), 'Back to the normal limit.')}>Use normal limit</button>}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
