import { useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors } from '../utils'

const METRIC = { SOIL_MOISTURE: 'Soil moisture', TEMPERATURE: 'Temperature', AGRONOMIC_INDEX: 'Agronomic index' }
const UNIT = { SOIL_MOISTURE: '%', TEMPERATURE: ' °C', AGRONOMIC_INDEX: '' }
const RANGE = { SOIL_MOISTURE: [0, 100], TEMPERATURE: [-10, 60], AGRONOMIC_INDEX: [0, 100] }
const OP = { LT: 'is below', LTE: 'is at or below', GT: 'is above', GTE: 'is at or above' }
const BLANK = { crop_code: '', metric: 'SOIL_MOISTURE', operator: 'LT', threshold: '', severity: 'WARNING', template_key: '', is_active: true }

export default function Rules() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const { data: rows, error, loading, reload } = useLoad(() => api.rules(), [])
  const { data: templates } = useLoad(() => api.templates(), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const open = (f = {}) => { setForm({ ...BLANK, ...f }); setErrors({}); setFormError(''); setNote('') }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const editing = form && form.rule_id

  function check() {
    const e = {}, t = Number(form.threshold)
    if (!editing && !form.crop_code) e.crop_code = 'Choose a crop.'
    if (form.threshold === '' || Number.isNaN(t)) e.threshold = 'Enter a number.'
    else {
      const [lo, hi] = RANGE[form.metric]
      if (t < lo || t > hi) e.threshold = `For ${METRIC[form.metric].toLowerCase()}, use a value from ${lo} to ${hi}.`
    }
    if (!form.template_key) e.template_key = 'Choose a message.'
    return e
  }

  async function save(ev) {
    ev.preventDefault()
    const e = check()
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const body = { operator: form.operator, threshold: Number(form.threshold), template_key: form.template_key, is_active: form.is_active }
      if (editing) await api.updateRule(form.rule_id, body)
      else await api.createRule({ ...body, crop_code: form.crop_code, metric: form.metric, severity: form.severity })
      setNote(editing ? 'Rule updated.' : 'Rule added.')
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  const columns = [
    { key: 'crop_name', label: 'Crop' },
    { key: 'condition', label: 'When', render: (r) => `${METRIC[r.metric]} ${OP[r.operator]} ${r.threshold}${UNIT[r.metric]}` },
    { key: 'severity', label: 'Severity', render: (r) => <StatusBadge value={r.severity} /> },
    { key: 'template_body', label: 'Message sent', render: (r) => <span className="text-muted">{r.template_body}</span> },
    { key: 'is_active', label: 'State', render: (r) => <StatusBadge value={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
    ...(admin ? [{ key: 'actions', label: 'Actions', render: (r) => (
      <button type="button" className="btn-quiet px-3 py-1" onClick={() => open({ rule_id: r.rule_id, crop_code: r.crop_code, metric: r.metric, operator: r.operator, threshold: String(r.threshold), severity: r.severity, template_key: r.template_key, is_active: r.is_active })}>Edit<span className="sr-only"> {r.crop_name} {METRIC[r.metric]} rule</span></button>) }] : []),
  ]

  return (
    <>
      <PageHeader title="Alert rules" actions={admin && <button type="button" className="btn-primary" onClick={() => open()}>Add rule</button>}>
        {admin ? 'The limits that decide when a farmer gets a text. Starting values come from extension guidance and are not certified.' : 'The limits that decide when a farmer gets a text. Only administrators can change them.'}
      </PageHeader>
      <Notice kind="ok">{note}</Notice>
      <Notice>{error}</Notice>

      {form && (
        <form onSubmit={save} noValidate className="panel mb-6 grid gap-4 p-5 sm:grid-cols-3" aria-label={editing ? 'Edit rule' : 'Add rule'}>
          <h2 className="text-lg font-semibold sm:col-span-3">{editing ? 'Edit rule' : 'Add a rule'}</h2>
          {formError && <div className="sm:col-span-3"><Notice>{formError}</Notice></div>}
          <Field label="Crop" error={errors.crop_code}>
            {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')} disabled={editing}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
          </Field>
          <Field label="Measurement" error={errors.metric}>
            {(p) => <select {...p} value={form.metric} onChange={set('metric')} disabled={editing}>{Object.entries(METRIC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          </Field>
          <Field label="Severity" error={errors.severity}>
            {(p) => <select {...p} value={form.severity} onChange={set('severity')} disabled={editing}>{['INFO', 'WARNING', 'CRITICAL'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}</select>}
          </Field>
          <Field label="Condition" error={errors.operator}>
            {(p) => <select {...p} value={form.operator} onChange={set('operator')}>{Object.entries(OP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          </Field>
          <Field label={`Threshold${UNIT[form.metric] ? ` (${UNIT[form.metric].trim()})` : ''}`} name="threshold" value={form.threshold} onChange={set('threshold')} error={errors.threshold} inputMode="decimal" hint={`Allowed: ${RANGE[form.metric][0]} to ${RANGE[form.metric][1]}.`} autoComplete="off" />
          <Field label="Message" error={errors.template_key}>
            {(p) => <select {...p} value={form.template_key} onChange={set('template_key')}><option value="">Choose…</option>{(templates || []).map((t) => <option key={t.template_key} value={t.template_key}>{t.template_key.replaceAll('_', ' ').toLowerCase()}</option>)}</select>}
          </Field>
          <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-3"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} className="h-4 w-4" /> Rule is active</label>
          <div className="flex gap-3 sm:col-span-3">
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add rule'}</button>
            <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Alert rules" columns={columns} rows={rows || []} rowKey={(r) => r.rule_id} empty="No rules yet." />}
    </>
  )
}
