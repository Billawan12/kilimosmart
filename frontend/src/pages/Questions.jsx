import { useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useLoad } from '../hooks/useLoad'
import { ago, apiErrors, plural, smsLength, when } from '../utils'

const PREFIX = 'KILIMOSMART: '

function Answer({ q, onDone }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const s = smsLength(PREFIX + text)
  async function submit(e) {
    e.preventDefault()
    if (!text.trim()) { setErr('Write the answer first.'); return }
    setBusy(true); setErr('')
    try {
      const r = await api.answerQuestion(q.question_id, text.trim())
      toast(r.reply_status === 'SENT' ? 'Answer sent by SMS.' : 'Saved, but the SMS failed to send. Check the SMS gateway.', r.reply_status === 'SENT' ? undefined : 'error')
      onDone()
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} className="mt-4 border-t border-line pt-4">
      <Field label={`Answer to ${q.farmer_name} (sent by SMS)`} error={err}>
        {(p) => <textarea {...p} rows={3} maxLength={320} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <p className="mt-1 text-xs text-muted">{s.chars} characters with the KILIMOSMART prefix, {plural(s.parts, 'text message', 'text messages')}{s.unicode ? '. Special characters make each text shorter.' : '.'}</p>
      <button type="submit" className="btn-primary mt-3 px-3 py-1.5" disabled={busy}>{busy ? 'Sending…' : 'Send answer'}</button>
    </form>
  )
}

export default function Questions() {
  const toast = useToast()
  const [show, setShow] = useState('OPEN')
  const { data: rows, error, loading, reload } = useLoad(() => api.questions(), [])
  const { data: farmers } = useLoad(() => api.farmers({ limit: 200 }), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const all = rows || []
  const nOpen = all.filter((q) => q.status === 'OPEN').length
  const late = all.filter((q) => q.status === 'OPEN' && q.is_overdue).length
  const shown = all.filter((q) => show === 'ALL' || q.status === show)

  async function log(ev) {
    ev.preventDefault()
    const e = {}
    if (!form.farmer_id) e.farmer_id = 'Choose the farmer who asked.'
    if (!form.question.trim()) e.question = 'Write what the farmer asked.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.logQuestion({ farmer_id: Number(form.farmer_id), question: form.question.trim() })
      toast('Question logged.'); setForm(null); setShow('OPEN'); reload()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  return (
    <>
      <PageHeader title="Farmer questions" actions={<button type="button" className="btn-primary" onClick={() => { setForm({ farmer_id: '', question: '' }); setErrors({}); setFormError('') }}>Log a question</button>}>
        When a farmer texts the cooperative’s number, the question arrives here by itself once the SMS gateway is connected. You can also log a phone call. Answer by SMS and aim to reply within 24 hours.
      </PageHeader>
      <Notice>{error}</Notice>

      {form && (
        <Drawer title="Log a farmer’s question" onClose={() => setForm(null)}>
          <form onSubmit={log} noValidate className="space-y-4">
            <Notice>{formError}</Notice>
            <Field label="Farmer" error={errors.farmer_id}>
              {(p) => <select {...p} value={form.farmer_id} onChange={(e) => setForm({ ...form, farmer_id: e.target.value })}><option value="">Choose…</option>{(farmers || []).map((f) => <option key={f.farmer_id} value={f.farmer_id}>{f.full_name}</option>)}</select>}
            </Field>
            <Field label="What they asked" error={errors.question}>
              {(p) => <textarea {...p} rows={4} maxLength={500} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} />}
            </Field>
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Log question'}</button>
              <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        </Drawer>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Show">
        {[['OPEN', `Waiting (${nOpen})`], ['ANSWERED', 'Answered'], ['ALL', 'All']].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={show === v} onClick={() => setShow(v)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${show === v ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-river/60 hover:bg-river-soft'}`}>{l}</button>
        ))}
        {late > 0 && <span className="ml-2 text-sm font-semibold text-critical">{`${plural(late, 'question is', 'questions are')} past 24 hours`}</span>}
      </div>

      {loading && !rows ? <p className="text-muted">Loading…</p> : shown.length === 0 ? (
        <p className="panel px-5 py-10 text-center text-muted">{show === 'OPEN' ? 'No questions waiting. Log one when a farmer texts or calls.' : 'Nothing to show here.'}</p>
      ) : (
        <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))]">
          {shown.map((q) => (
            <li key={q.question_id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{q.farmer_name}</p>
                  <p className="text-sm text-muted">{q.phone_number} · asked {ago(q.created_at)}</p>
                  {q.opted_out && <p className="mt-1 text-xs font-semibold text-warn">This farmer texted STOP, so your answer will be saved but not sent. Call them instead.</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${q.status === 'ANSWERED' ? 'bg-ok-soft text-ok' : q.is_overdue ? 'bg-critical-soft text-critical' : 'bg-gold-soft text-warn'}`}>
                  {q.status === 'ANSWERED' ? 'Answered' : q.is_overdue ? 'Past 24 hours' : `Reply by ${when(q.due_at)}`}
                </span>
              </div>
              <blockquote className="mt-3 whitespace-pre-line rounded-lg bg-ground px-4 py-3 text-sm">{q.question}</blockquote>
              {q.status === 'ANSWERED' ? (
                <div className="mt-3 text-sm">
                  <p className="font-semibold">Your answer, {q.reply_status === 'SENT' ? 'sent by SMS' : 'SMS failed to send'}</p>
                  <p className="mt-1">{q.answer}</p>
                  <p className="mt-1 text-xs text-muted">{when(q.answered_at)}</p>
                </div>
              ) : <Answer q={q} onDone={reload} />}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
