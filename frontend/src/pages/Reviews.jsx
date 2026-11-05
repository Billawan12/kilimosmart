import { useState } from 'react'
import { api } from '../api/client'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, downloadCsv, when } from '../utils'

const SCALE = [[1, 'Strongly disagree'], [2, 'Disagree'], [3, 'Neutral'], [4, 'Agree'], [5, 'Strongly agree']]
const band = (s) => (s === null || s === undefined ? '' : s >= 80.3 ? 'Excellent' : s >= 68 ? 'Good' : s >= 51 ? 'Okay' : 'Poor')
const BLANK = { reviewer_name: '', reviewer_role: '', organisation: '', overall_comment: '' }

export default function Reviews() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const toast = useToast()
  const { data: form } = useLoad(() => api.reviewForm(), [])
  const { data: past, reload } = useLoad(() => (admin ? api.reviews() : Promise.resolve(null)), [admin])
  const [who, setWho] = useState(BLANK)
  const [tasks, setTasks] = useState({})
  const [taskNotes, setTaskNotes] = useState({})
  const [sus, setSus] = useState({})
  const [errors, setErrors] = useState({})
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(ev) {
    ev.preventDefault()
    const e = {}
    if (who.reviewer_name.trim().length < 2) e.reviewer_name = 'Enter the reviewer’s name.'
    if (who.reviewer_role.trim().length < 2) e.reviewer_role = 'Enter their role, such as extension officer.'
    const missing = form.statements.filter((s) => !sus[s.item_key]).length
    if (missing) e.sus = `Answer all ten statements. ${missing} still to answer.`
    setErrors(e); setErr('')
    if (Object.keys(e).length) return
    setBusy(true)
    const answers = [
      ...form.statements.map((s) => ({ item_key: s.item_key, score: sus[s.item_key], comment: '' })),
      ...form.tasks.filter((t) => tasks[t.item_key] !== undefined || taskNotes[t.item_key]).map((t) => ({ item_key: t.item_key, score: tasks[t.item_key] ?? null, comment: (taskNotes[t.item_key] || '').trim() })),
    ]
    try {
      const r = await api.submitReview({ ...who, answers })
      setResult(r); toast('Review saved.'); setWho(BLANK); setTasks({}); setTaskNotes({}); setSus({}); reload()
    } catch (x) { const r = apiErrors(x); setErrors(r.fields); setErr(r.message) }
    setBusy(false)
  }

  function exportCsv() {
    downloadCsv('kilimosmart-reviews.csv', [
      { label: 'Reviewer', key: 'reviewer_name' }, { label: 'Role', key: 'reviewer_role' }, { label: 'Organisation', key: 'organisation' },
      { label: 'Date', key: 'created_at' }, { label: 'SUS score', key: 'sus_score' }, { label: 'Tasks done', value: (r) => `${r.tasks_done}/${r.tasks_total}` }, { label: 'Comment', key: 'overall_comment' },
    ], past.reviews)
  }

  return (
    <>
      <PageHeader title="Reviewer pack">
        A short structured review for an extension officer, cooperative leader or supervisor. They try seven tasks, then answer the ten-statement System Usability Scale. The scores are stored so the evaluation chapter can quote real numbers.
      </PageHeader>
      <Notice>{err}</Notice>
      {result && (
        <div className="panel mb-6 border-river p-4" role="status">
          <p className="font-display text-lg font-bold">Review saved</p>
          <p className="mt-1 text-sm">{`System Usability Scale score: ${result.sus_score} out of 100${band(result.sus_score) ? ` (${band(result.sus_score)})` : ''}.`}</p>
        </div>
      )}

      {!form ? <p className="text-muted">Loading…</p> : (
        <form onSubmit={submit} noValidate className="grid max-w-3xl gap-8" aria-label="Reviewer pack">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Reviewer name" value={who.reviewer_name} maxLength={100} onChange={(e) => setWho({ ...who, reviewer_name: e.target.value })} error={errors.reviewer_name} />
            <Field label="Role" value={who.reviewer_role} maxLength={100} onChange={(e) => setWho({ ...who, reviewer_role: e.target.value })} error={errors.reviewer_role} />
            <Field label="Organisation (optional)" value={who.organisation} maxLength={100} onChange={(e) => setWho({ ...who, organisation: e.target.value })} error={errors.organisation} />
          </section>

          <section>
            <h2 className="section-title">Tasks to try</h2>
            <p className="mt-1 text-sm text-muted">Mark each one as done, or not done, and note anything that got in the way.</p>
            <ol className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
              {form.tasks.map((t, i) => (
                <li key={t.item_key} className="grid gap-2 px-4 py-3">
                  <p className="font-semibold"><span className="text-muted">{i + 1}.</span> {t.text}</p>
                  <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t.text}>
                    {[[1, 'Done'], [0, 'Could not do it']].map(([v, l]) => (
                      <label key={v} className={`cursor-pointer rounded-full border px-3 py-1 text-sm font-semibold ${tasks[t.item_key] === v ? 'border-river bg-river-soft text-river' : 'border-line'}`}>
                        <input type="radio" className="sr-only" name={t.item_key} checked={tasks[t.item_key] === v} onChange={() => setTasks({ ...tasks, [t.item_key]: v })} />{l}
                      </label>
                    ))}
                    <input aria-label={`Note for task ${i + 1}`} placeholder="Note (optional)" maxLength={500} className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" value={taskNotes[t.item_key] || ''} onChange={(e) => setTaskNotes({ ...taskNotes, [t.item_key]: e.target.value })} />
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="section-title">How usable is it?</h2>
            <p className="mt-1 text-sm text-muted">1 is strongly disagree, 5 is strongly agree. Answer every statement.</p>
            <ol className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
              {form.statements.map((s, i) => (
                <li key={s.item_key} className="px-4 py-3">
                  <p className="font-semibold"><span className="text-muted">{i + 1}.</span> {s.text}</p>
                  <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={s.text}>
                    {SCALE.map(([v, l]) => (
                      <label key={v} title={l} className={`cursor-pointer rounded-full border px-3.5 py-1 text-sm font-semibold ${sus[s.item_key] === v ? 'border-river bg-river-soft text-river' : 'border-line'}`}>
                        <input type="radio" className="sr-only" name={s.item_key} checked={sus[s.item_key] === v} onChange={() => setSus({ ...sus, [s.item_key]: v })} /><span aria-hidden="true">{v}</span><span className="sr-only">{l}</span>
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
            {errors.sus && <p className="mt-2 text-sm font-semibold text-critical">{errors.sus}</p>}
            {errors.answers && <p className="mt-2 text-sm font-semibold text-critical">{errors.answers}</p>}
          </section>

          <Field label="Anything else? (optional)" value={who.overall_comment} maxLength={1000} onChange={(e) => setWho({ ...who, overall_comment: e.target.value })} error={errors.overall_comment} />
          <div><button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save review'}</button></div>
        </form>
      )}

      {admin && past && (
        <>
          <div className="mt-10 flex flex-wrap items-center justify-between gap-3"><h2 className="section-title">Results so far</h2>{past.count > 0 && <button type="button" className="btn-quiet" onClick={exportCsv}>Download CSV</button>}</div>
          <StatStrip items={[{ label: 'Reviews', value: past.count }, { label: 'Mean SUS score', value: past.mean_sus === null ? '–' : past.mean_sus, note: past.mean_sus === null ? 'Needs at least one review' : band(past.mean_sus) + '. 68 is the usual average.' }]} />
          {past.count === 0 ? <p className="panel mt-3 px-4 py-8 text-center text-sm text-muted">No reviews yet.</p> : (
            <ul className="panel mt-3 divide-y divide-line">
              {past.reviews.map((r) => (
                <li key={r.review_id} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2"><p><span className="font-semibold">{r.reviewer_name}</span> <span className="text-muted">{r.reviewer_role}{r.organisation && `, ${r.organisation}`}</span></p><p className="text-sm text-muted">{when(r.created_at)}</p></div>
                  <p className="text-sm">{`SUS ${r.sus_score ?? '–'} · ${r.tasks_done} of ${r.tasks_total} tasks done`}</p>
                  {r.overall_comment && <p className="mt-1 text-sm" translate="no">{r.overall_comment}</p>}
                  {r.comments.filter((c) => !c.item_key.startsWith('sus')).map((c) => <p key={c.item_key} className="mt-1 text-sm text-muted" translate="no">{c.comment}</p>)}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}
