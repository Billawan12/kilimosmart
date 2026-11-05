import { useState } from 'react'
import { api } from '../api/client'
import { apiErrors, when } from '../utils'
import Drawer from './Drawer'
import Field from './Field'
import Notice from './Notice'
import { useToast } from './Toast'

/** Record who checked a rule's limit, and where the figure comes from. */
export function RuleReview({ rule, onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ reviewed_by: rule.reviewed_by || '', source_note: rule.source_note || '' })
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState('')
  async function save(ev) {
    ev.preventDefault()
    if (f.reviewed_by.trim().length < 2) return setErrors({ reviewed_by: 'Enter the name of the person who checked it.' })
    try { await api.reviewRule(rule.rule_id, { reviewed_by: f.reviewed_by.trim(), source_note: f.source_note.trim() }); toast('Review recorded.'); onDone() } catch (x) { const r = apiErrors(x); setErrors(r.fields); setMsg(r.message) }
  }
  return (
    <Drawer title="Record a review" subtitle="Say who checked this limit and where it comes from." onClose={onClose}>
      <form onSubmit={save} noValidate className="grid gap-5" aria-label="Record a review">
        <Notice>{msg}</Notice>
        <Field label="Checked by" value={f.reviewed_by} maxLength={100} onChange={(e) => setF({ ...f, reviewed_by: e.target.value })} error={errors.reviewed_by} hint="A name and role, for example an extension officer." />
        <Field label="Where the figure comes from" value={f.source_note} maxLength={300} onChange={(e) => setF({ ...f, source_note: e.target.value })} error={errors.source_note} hint="A document, a person, or a field trial. Leave it empty if there is none." />
        <div className="flex gap-3"><button type="submit" className="btn-primary">Save review</button><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Drawer>
  )
}

/** Approve a message after a person has read it. Arabic text should be read by a native speaker. */
export function TemplateReview({ templates, onDone }) {
  const toast = useToast()
  const [who, setWho] = useState('')
  const [msg, setMsg] = useState('')
  async function set(t, approved) {
    if (who.trim().length < 2) return setMsg('Enter your name first, so the approval is recorded against a person.')
    setMsg('')
    try { await api.reviewTemplate(t.template_key, { approved, reviewed_by: who.trim() }); toast(approved ? 'Message approved.' : 'Sent back for review.'); onDone() } catch (x) { setMsg(x.message) }
  }
  return (
    <section className="mt-12" aria-labelledby="tr-h">
      <h2 id="tr-h" className="section-title">Message review</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">Every message should be read by a person before farmers rely on it. Arabic messages in particular should be checked by a native speaker.</p>
      <div className="mt-3 max-w-sm"><Field label="Your name" value={who} maxLength={100} onChange={(e) => setWho(e.target.value)} /></div>
      <Notice>{msg}</Notice>
      <ul className="panel mt-3 divide-y divide-line">
        {templates.map((t) => (
          <li key={t.template_key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-64"><p className="text-sm" translate="no" dir="auto">{t.body}</p><p className="mt-1 text-xs text-muted">{t.review_status === 'APPROVED' ? `Approved by ${t.reviewed_by}${t.reviewed_at ? `, ${when(t.reviewed_at)}` : ''}` : 'Not reviewed yet'}</p></div>
            {t.review_status === 'APPROVED'
              ? <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => set(t, false)}>Send back<span className="sr-only" translate="no"> {t.template_key}</span></button>
              : <button type="button" className="btn-primary px-3 py-1.5" onClick={() => set(t, true)}>Approve<span className="sr-only" translate="no"> {t.template_key}</span></button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
