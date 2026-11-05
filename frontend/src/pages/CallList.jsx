import { useState } from 'react'
import { api } from '../api/client'
import Icon from '../components/Icon'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useLoad } from '../hooks/useLoad'
import { ago } from '../utils'

export default function CallList() {
  const toast = useToast()
  const [show, setShow] = useState('OPEN')
  const { data: rows, error, loading, reload } = useLoad(() => api.calls(show), [show])
  const [err, setErr] = useState('')

  async function done(c) {
    setErr('')
    try { await api.markCalled(c.call_id); toast(`Marked ${c.farmer_name} as called.`); reload() } catch (e) { setErr(e.message); reload() }
  }

  return (
    <>
      <PageHeader title="Call list">
        Some farmers cannot read text messages. When an alert is meant for one of them, it appears here instead. Phone the farmer and read the message out. You can switch a farmer to this list on the Farmers page.
      </PageHeader>
      <Notice>{err || error}</Notice>
      <div className="mb-4 flex gap-2" role="group" aria-label="Show">
        {[['OPEN', 'To call'], ['DONE', 'Called']].map(([k, v]) => (
          <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${show === k ? 'border-ink bg-ink text-white' : 'border-line bg-surface'}`}>{v}</button>
        ))}
      </div>
      {loading && !rows ? <p className="text-muted">Loading…</p> : (rows || []).length === 0 ? (
        <div className="panel px-4 py-10 text-center text-sm text-muted">{show === 'OPEN' ? 'No calls waiting. Alerts for farmers on the call list will appear here.' : 'No calls have been marked as done yet.'}</div>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.call_id} className="panel p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-lg font-bold">{c.farmer_name}</p>
                <p className="text-sm text-muted">{show === 'OPEN' ? `Alert ${ago(c.created_at)}` : `Called ${ago(c.done_at)}`}</p>
              </div>
              <p className="figure-num mt-1 text-lg" dir="ltr">{c.phone_number}</p>
              <p className="mt-3 rounded-lg bg-ground px-3 py-2" translate="no" dir="auto">{c.script.replace(/^(KILIMOSMART|كيلموسمارت):\s*/, '')}</p>
              <p className="mt-1 text-xs text-muted">{`Read this out in ${c.preferred_language === 'ar' ? 'Arabic' : 'English'}, or in the farmer’s own language.`}</p>
              {show === 'OPEN' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`tel:${c.phone_number}`} className="btn-primary inline-flex items-center gap-2"><Icon name="phone" className="h-4 w-4" />Call<span className="sr-only"> {c.farmer_name}</span></a>
                  <button type="button" className="btn-quiet" onClick={() => done(c)}>Mark as called<span className="sr-only"> {c.farmer_name}</span></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {(rows || []).length > 0 && <p className="mt-3 text-sm text-muted">{rows.length === 1 ? '1 call' : `${rows.length} calls`}</p>}
    </>
  )
}
