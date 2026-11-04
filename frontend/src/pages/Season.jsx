import { useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, plural, smsLength } from '../utils'
import { locale } from '../i18n'

const PREFIX = 'KILIMOSMART: '
const day = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
const month = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
const iso = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10) }
const BLANK = { crop_code: '', title: '', message: '', due_date: iso(7), cooperative_id: '' }

function Counter({ text }) {
  const s = smsLength(PREFIX + text)
  return <p className="mt-1 text-xs text-muted">{s.chars} characters with the KILIMOSMART prefix, {plural(s.parts, 'text message', 'text messages')} per farmer{s.unicode ? '. Special characters make each text shorter.' : '.'}</p>
}

export default function Season() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const toast = useToast()
  const [crop, setCrop] = useState('')
  const { data: tasks, error, loading, reload } = useLoad(() => api.seasonTasks({ crop_code: crop }), [crop])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: coops } = useLoad(() => (admin ? api.cooperatives() : Promise.resolve([])), [admin])
  const [form, setForm] = useState(null)
  const [sending, setSending] = useState(null)
  const [recipients, setRecipients] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const editing = form && form.task_id
  const open = (f = {}) => { setForm({ ...BLANK, ...f }); setErrors({}); setFormError(''); setPageError('') }

  async function save(ev) {
    ev.preventDefault()
    const e = {}
    if (!editing && !form.crop_code) e.crop_code = 'Choose a crop.'
    if (form.title.trim().length < 2) e.title = 'Give the reminder a short title.'
    if (!form.message.trim()) e.message = 'Write the text farmers will receive.'
    if (!form.due_date) e.due_date = 'Choose a date.'
    if (admin && !editing && !form.cooperative_id) e.cooperative_id = 'Choose a cooperative.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const body = { title: form.title.trim(), message: form.message.trim(), due_date: form.due_date }
      if (editing) await api.updateTask(form.task_id, body)
      else await api.createTask({ ...body, crop_code: form.crop_code, ...(admin ? { cooperative_id: Number(form.cooperative_id) } : {}) })
      toast(editing ? 'Reminder updated.' : 'Reminder planned.')
      setForm(null); reload()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  async function act(fn, ok) {
    setPageError('')
    try { await fn(); toast(ok); reload() } catch (err) { setPageError(err.message); reload() }
  }

  async function beginSend(t) {
    setSending(t); setRecipients(null); setFormError('')
    try { setRecipients((await api.taskRecipients(t.task_id)).count) } catch (err) { setFormError(err.message) }
  }
  async function confirmSend() {
    setBusy(true)
    try {
      const r = await api.sendTask(sending.task_id)
      toast(`Sent to ${plural(r.sent_count, 'farmer', 'farmers')}${r.failed_count ? `, ${r.failed_count} failed` : ''}.`)
      setSending(null); reload()
    } catch (err) { setFormError(err.message) }
    setBusy(false)
  }

  const list = tasks || []
  const groups = []
  list.forEach((t) => { const m = month(t.due_date); const g = groups.find((x) => x.m === m); if (g) g.items.push(t); else groups.push({ m, items: [t] }) })
  const overdue = list.filter((t) => t.is_overdue).length

  const chip = (t) => t.status === 'SENT' ? ['bg-ok-soft text-ok', `Sent ${t.sent_count ? `to ${t.sent_count}` : ''}`.trim()]
    : t.status === 'SKIPPED' ? ['bg-ground text-muted', 'Skipped']
    : t.is_overdue ? ['bg-critical-soft text-critical', 'Overdue'] : ['bg-river-soft text-river', 'Planned']

  return (
    <>
      <PageHeader title="Season calendar" actions={<button type="button" className="btn-primary" onClick={() => open()}>Plan a reminder</button>}>
        Plan the texts farmers get at the right moment in the season. You write each message, and nothing is sent until you choose Send now.
      </PageHeader>
      <Notice>{error || pageError}</Notice>

      {form && (
        <Drawer title={editing ? 'Edit reminder' : 'Plan a reminder'} subtitle="Farmers with an active node for this crop will receive it." onClose={() => setForm(null)}>
          <form onSubmit={save} noValidate className="space-y-4">
            <Notice>{formError}</Notice>
            {admin && !editing && (
              <Field label="Cooperative" error={errors.cooperative_id}>
                {(p) => <select {...p} value={form.cooperative_id} onChange={set('cooperative_id')}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}
              </Field>
            )}
            {!editing && (
              <Field label="Crop" error={errors.crop_code}>
                {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
              </Field>
            )}
            <Field label="Title (only you see this)" name="title" value={form.title} onChange={set('title')} error={errors.title} maxLength={80} autoComplete="off" />
            <Field label="Send on" type="date" name="due_date" value={form.due_date} onChange={set('due_date')} error={errors.due_date} />
            <Field label="Text farmers will receive" error={errors.message}>
              {(p) => <><textarea {...p} rows={5} maxLength={320} value={form.message} onChange={set('message')} /><Counter text={form.message} /></>}
            </Field>
            <p className="rounded-lg bg-ground px-3 py-2 text-xs text-muted">Write advice your cooperative’s adviser has approved. The system does not suggest farming advice.</p>
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Plan reminder'}</button>
              <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        </Drawer>
      )}

      {sending && (
        <Drawer title="Send this reminder?" subtitle={`${sending.crop_name} · ${day(sending.due_date)}`} onClose={() => setSending(null)}>
          <Notice>{formError}</Notice>
          <p className="mb-2 text-sm font-semibold">Farmers will receive</p>
          <blockquote className="rounded-lg bg-ground px-4 py-3 text-sm">{PREFIX}{sending.message}</blockquote>
          <p className="mt-4 text-sm">{recipients === null ? 'Counting farmers…' : recipients === 0 ? `No farmer here has an active ${sending.crop_name} node, so nobody would receive this.` : `It will go to ${plural(recipients, 'farmer', 'farmers')} with an active ${sending.crop_name} node.`}</p>
          <div className="mt-5 flex gap-3">
            <button type="button" className="btn-primary" disabled={busy || !recipients} onClick={confirmSend}>{busy ? 'Sending…' : 'Send now'}</button>
            <button type="button" className="btn-quiet" onClick={() => setSending(null)}>Cancel</button>
          </div>
        </Drawer>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by crop">
        {[['', 'All crops'], ...(crops || []).map((c) => [c.crop_code, c.crop_name])].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={crop === v} onClick={() => setCrop(v)}
            className={`rounded-full border px-3 py-1 text-sm font-medium ${crop === v ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-ink/40'}`}>{l}</button>
        ))}
        {overdue > 0 && <span className="ml-2 text-sm font-semibold text-critical">{`${plural(overdue, 'reminder is', 'reminders are')} overdue`}</span>}
      </div>

      {loading && !tasks ? <p className="text-muted">Loading…</p> : list.length === 0 ? (
        <p className="panel px-5 py-10 text-center text-muted">No reminders planned yet. Choose “Plan a reminder” to schedule the first text of the season.</p>
      ) : groups.map((g) => (
        <section key={g.m} className="mb-8" aria-label={g.m}>
          <h2 className="mb-3 font-display text-xl font-bold">{g.m}</h2>
          <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
            {g.items.map((t) => {
              const [cls, label] = chip(t)
              return (
                <li key={t.task_id} className="panel flex flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{t.title}</p>
                      <p className="text-sm text-muted">{t.crop_name} · {day(t.due_date)}{admin ? ` · ${t.cooperative_name}` : ''}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
                  </div>
                  <p className="mt-3 flex-1 rounded-lg bg-ground px-3 py-2 text-sm">{t.message}</p>
                  {t.failed_count > 0 && <p className="mt-2 text-xs font-semibold text-critical">{`${plural(t.failed_count, 'text', 'texts')} failed to send.`}</p>}
                  {t.status === 'SCHEDULED' && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                      <button type="button" className="btn-primary px-3 py-1.5" onClick={() => beginSend(t)}>Send now</button>
                      <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => open({ task_id: t.task_id, title: t.title, message: t.message, due_date: t.due_date })}>Edit</button>
                      <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => act(() => api.updateTask(t.task_id, { status: 'SKIPPED' }), 'Skipped.')}>Skip</button>
                      <button type="button" className="btn-quiet px-3 py-1.5 text-critical" onClick={() => act(() => api.deleteTask(t.task_id), 'Deleted.')}>Delete</button>
                    </div>
                  )}
                  {t.status === 'SKIPPED' && (
                    <div className="mt-3 flex gap-2 border-t border-line pt-3">
                      <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => act(() => api.updateTask(t.task_id, { status: 'SCHEDULED' }), 'Planned again.')}>Plan again</button>
                      <button type="button" className="btn-quiet px-3 py-1.5 text-critical" onClick={() => act(() => api.deleteTask(t.task_id), 'Deleted.')}>Delete</button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
