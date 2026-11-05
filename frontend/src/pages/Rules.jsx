import { useMemo, useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import PhoneScreen from '../components/PhoneScreen'
import StagesPanel from '../components/StagesPanel'
import { RuleReview, TemplateReview } from '../components/ReviewDrawers'
import StatusBadge from '../components/StatusBadge'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, smsLength, when } from '../utils'

const METRIC = { SOIL_MOISTURE: 'Soil moisture', TEMPERATURE: 'Temperature', AGRONOMIC_INDEX: 'Nutrient index' }
const UNIT = { SOIL_MOISTURE: '%', TEMPERATURE: ' °C', AGRONOMIC_INDEX: '' }
const RANGE = { SOIL_MOISTURE: [0, 100], TEMPERATURE: [-10, 60], AGRONOMIC_INDEX: [0, 100] }
const OP = { LT: 'is below', LTE: 'is at or below', GT: 'is above', GTE: 'is at or above' }
const OP_SENTENCE = { LT: 'falls below', LTE: 'falls to or below', GT: 'rises above', GTE: 'rises to or above' }
const PREFIX = { SOIL_MOISTURE: 'moisture', TEMPERATURE: 'heat', AGRONOMIC_INDEX: 'nutrient' }
const BLANK = { crop_code: '', metric: 'SOIL_MOISTURE', operator: 'LT', threshold: '', severity: 'WARNING', template_key: '', is_active: true }

const isPlaceholder = (body) => /\[PLACEHOLDER/i.test(body || '')
const templateName = (key) => {
  const [, base, loc] = key.match(/^(.*)_(en|ar)$/) || [null, key, '']
  const words = base.replaceAll('_', ' ')
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}${loc ? ` (${loc === 'en' ? 'English' : 'Arabic'})` : ''}`
}
/** A believable value just past the limit, so the preview reads like a real alert. */
function sampleValue(op, threshold, metric) {
  const t = Number(threshold)
  if (threshold === '' || Number.isNaN(t)) return metric === 'TEMPERATURE' ? '38.0' : '18.0'
  const lo = RANGE[metric][0], hi = RANGE[metric][1]
  const v = op === 'LT' || op === 'LTE' ? Math.max(lo, t - 2) : Math.min(hi, t + 2)
  return v.toFixed(1)
}
const alertTitle = (body) => (body.replace(/^KILIMOSMART:\s*/, '').split(/\.\s/)[0] || body).replace(/\.$/, '')

function Preview({ form, templates }) {
  const tpl = (templates || []).find((t) => t.template_key === form.template_key)
  if (!tpl) return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">Choose a message and you will see it here, exactly as the farmer’s phone will show it.</p>
  const body = tpl.body.replaceAll('{value}', sampleValue(form.operator, form.threshold, form.metric))
  const len = smsLength(body)
  return (
    <div>
      <PhoneScreen message={{ body, created_at: new Date().toISOString() }} caption="Preview with a sample reading" />
      <p className={`mt-3 text-center text-sm ${len.parts > 1 ? 'font-semibold text-warn' : 'text-muted'}`} aria-live="polite">
        {len.chars} characters · {len.parts} text message{len.parts === 1 ? '' : 's'}
      </p>
      {len.parts > 1 && <p className="mt-1 text-center text-sm text-warn">This is longer than one text message. Longer alerts cost more to send and can arrive in pieces.</p>}
      {len.unicode && <p className="mt-1 text-center text-sm text-warn">It uses characters that shrink each message to 70 characters.</p>}
      {isPlaceholder(tpl.body) && <p className="mt-3 rounded-md border border-gold/40 bg-gold-soft px-3 py-2 text-sm text-warn">This message is a placeholder. It is never sent to a farmer: they get the English text instead.</p>}
    </div>
  )
}

export default function Rules() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const toast = useToast()
  const { data: rows, error, loading, reload } = useLoad(() => api.rules(), [])
  const { data: templates, reload: reloadTemplates } = useLoad(() => api.templates(), [])
  const [reviewing, setReviewing] = useState(null)
  const { data: crops } = useLoad(() => api.crops(), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const open = (f = {}) => { setForm({ ...BLANK, ...f }); setErrors({}); setFormError('') }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const editing = form && form.rule_id

  const groups = useMemo(() => {
    const m = new Map()
    ;(rows || []).forEach((r) => { if (!m.has(r.crop_code)) m.set(r.crop_code, { name: r.crop_name, rules: [] }); m.get(r.crop_code).rules.push(r) })
    return [...m.values()]
  }, [rows])

  const offered = useMemo(() => {
    const all = templates || []
    if (!form) return all
    const mine = all.filter((t) => t.template_key.startsWith(PREFIX[form.metric] + '_') || t.template_key === form.template_key)
    return mine.length ? mine : all
  }, [templates, form])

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
      toast(editing ? 'Rule updated.' : 'Rule added.')
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  return (
    <>
      <PageHeader title="Alert rules" actions={admin && <button type="button" className="btn-primary" onClick={() => open()}>Add rule</button>}>
        {admin ? 'These limits decide when a farmer gets a text. The starting values come from extension guidance and are not certified.' : 'These limits decide when a farmer gets a text. Only administrators can change them.'}
      </PageHeader>
      <Notice>{error}</Notice>

      {loading && !rows ? <p className="text-muted">Loading…</p> : groups.length === 0 ? (
        <p className="panel px-5 py-10 text-center text-muted">No rules yet. {admin ? 'Add the first one to start sending alerts.' : 'An administrator needs to add them.'}</p>
      ) : groups.map((g) => (
        <section key={g.name} className="mb-10" aria-labelledby={`rules-${g.name}`}>
          <h2 id={`rules-${g.name}`} className="section-title">{g.name}</h2>
          <ul className="panel mt-3 divide-y divide-line">
            {g.rules.map((r) => (
              <li key={r.rule_id} className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 ${r.is_active ? '' : 'bg-ground'}`}>
                <div className="min-w-0 flex-1 basis-80">
                  <p className={`font-semibold ${r.is_active ? '' : 'text-muted'}`}>
                    Text the farmer when {METRIC[r.metric].toLowerCase()} {OP_SENTENCE[r.operator]} <span className="figure-num text-lg">{r.threshold}{UNIT[r.metric]}</span>
                  </p>
                  <p className="mt-1 text-sm text-muted"><span>{r.reviewed_by ? `Checked by ${r.reviewed_by}${r.reviewed_at ? `, ${when(r.reviewed_at)}` : ''}` : 'Not checked by anyone yet'}</span> · <span>{r.source_note ? `Source: ${r.source_note}` : 'No source recorded'}</span>{r.template_review_status !== 'APPROVED' && <> · <span>Message not reviewed</span></>}</p>
                  <p className="mt-1 text-sm text-muted">Sends: “{alertTitle(r.template_body).replace(/\s*\(.*\)/, '')}”{isPlaceholder(r.template_body) ? ' (placeholder text)' : ''}</p>
                </div>
                <div className="flex items-center gap-2"><StatusBadge value={r.severity} /><StatusBadge value={r.is_active ? 'ACTIVE' : 'INACTIVE'} /></div>
                {admin && <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => setReviewing(r)}>Record review<span className="sr-only"> {r.crop_name} {METRIC[r.metric]} rule</span></button>}
                {admin && <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => open({ rule_id: r.rule_id, crop_code: r.crop_code, metric: r.metric, operator: r.operator, threshold: String(r.threshold), severity: r.severity, template_key: r.template_key, is_active: r.is_active })}>Edit<span className="sr-only"> {r.crop_name} {METRIC[r.metric]} rule</span></button>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {admin && (rows || []).length > 0 && <StagesPanel rules={rows} crops={crops} />}
      {admin && (templates || []).length > 0 && <TemplateReview templates={templates} onDone={reloadTemplates} />}
      {reviewing && <RuleReview rule={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); reload() }} />}

      {form && (
        <Drawer wide title={editing ? 'Edit rule' : 'Add a rule'} subtitle="Change the limit or the message and watch the farmer’s phone update." onClose={() => setForm(null)}>
          <form onSubmit={save} noValidate className="grid gap-8 md:grid-cols-[1fr_17rem]" aria-label={editing ? 'Edit rule' : 'Add rule'}>
            <div className="grid content-start gap-5">
              {formError && <Notice>{formError}</Notice>}
              <Field label="Crop" error={errors.crop_code}>
                {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')} disabled={editing}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Measurement" error={errors.metric}>
                  {(p) => <select {...p} value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value, template_key: '' })} disabled={editing}>{Object.entries(METRIC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                </Field>
                <Field label="Severity" error={errors.severity}>
                  {(p) => <select {...p} value={form.severity} onChange={set('severity')} disabled={editing}>{['INFO', 'WARNING', 'CRITICAL'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}</select>}
                </Field>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Send when the reading" error={errors.operator}>
                  {(p) => <select {...p} value={form.operator} onChange={set('operator')}>{Object.entries(OP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                </Field>
                <Field label={`Limit${UNIT[form.metric] ? ` (${UNIT[form.metric].trim()})` : ''}`} name="threshold" value={form.threshold} onChange={set('threshold')} error={errors.threshold} inputMode="decimal" hint={`Allowed: ${RANGE[form.metric][0]} to ${RANGE[form.metric][1]}.`} autoComplete="off" />
              </div>
              <Field label="Message" error={errors.template_key}>
                {(p) => <select {...p} value={form.template_key} onChange={set('template_key')}><option value="">Choose…</option>{offered.map((t) => <option key={t.template_key} value={t.template_key}>{templateName(t.template_key)}</option>)}</select>}
              </Field>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} className="h-4 w-4" /> Rule is active</label>
              <div className="flex gap-3">
                <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add rule'}</button>
                <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
              </div>
            </div>
            <div className="md:sticky md:top-24 md:self-start"><Preview form={form} templates={templates} /></div>
          </form>
        </Drawer>
      )}
    </>
  )
}
