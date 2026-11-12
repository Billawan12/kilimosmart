import { useMemo, useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Icon from '../components/Icon'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import PhoneScreen from '../components/PhoneScreen'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { smsLength } from '../utils'
import { locale } from '../i18n'

const title = (body) => (body.replace(/^KILIMOSMART:\s*/, '').split(/\.\s/)[0] || body).replace(/\.$/, '')
const asDate = (ts) => new Date(/Z|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
const dayLabel = (ts) => {
  const d = asDate(ts), now = new Date()
  const key = (x) => x.toDateString()
  const yest = new Date(now); yest.setDate(now.getDate() - 1)
  if (key(d) === key(now)) return 'Today'
  if (key(d) === key(yest)) return 'Yesterday'
  return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
}
const clock = (ts) => asDate(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
const STATUSES = [['', 'All'], ['SENT', 'Sent'], ['QUEUED', 'Queued'], ['FAILED', 'Failed']]

export default function SmsLog() {
  const { data: rows, error, loading } = useLoad(() => api.sms(), [])
  const [term, setTerm] = useState('')
  const [status, setStatus] = useState('')
  const [pick, setPick] = useState(null)
  const [sheet, setSheet] = useState(false)

  const all = rows || []
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase()
    return all.filter((m) => (!status || m.status === status) && (!t || `${m.farmer_name} ${m.phone_number} ${m.body}`.toLowerCase().includes(t)))
  }, [all, term, status])
  const groups = useMemo(() => {
    const out = []
    shown.forEach((m) => { const l = dayLabel(m.created_at); const g = out[out.length - 1]; if (g && g.label === l) g.items.push(m); else out.push({ label: l, items: [m] }) })
    return out
  }, [shown])
  const selected = shown.find((m) => m.sms_id === pick) || shown[0] || null
  const count = (s) => all.filter((m) => m.status === s).length
  const choose = (m) => { setPick(m.sms_id); if (window.matchMedia('(max-width: 1023px)').matches) setSheet(true) }

  return (
    <>
      <PageHeader title="SMS log" actions={<button type="button" className="btn-quiet no-print inline-flex items-center gap-2" onClick={() => window.print()}><Icon name="print" className="h-4 w-4" />Print</button>}>
        Every message the system sends to a farmer. Choose one to see it on a phone, exactly as the farmer read it.
      </PageHeader>
      <Notice>{error}</Notice>

      <StatStrip label="Message totals" items={[
        { label: 'Messages', value: all.length },
        { label: 'Sent', value: count('SENT') },
        { label: 'Queued', value: count('QUEUED') },
        { label: 'Failed', value: count('FAILED'), note: count('FAILED') ? 'Check these first' : 'None' },
      ]} />

      <div className="no-print mt-8 flex flex-wrap items-end gap-4">
        <label className="block w-full max-w-xs text-sm font-semibold">Search by farmer, phone or words
          <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} className="input mt-1" autoComplete="off" />
        </label>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
          {STATUSES.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={status === v} onClick={() => setStatus(v)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${status === v ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-river/60 hover:bg-river-soft'}`}>{l}</button>
          ))}
        </div>
      </div>

      {loading && !rows ? <p className="mt-8 text-muted">Loading…</p> : shown.length === 0 ? (
        <p className="panel mt-8 px-5 py-10 text-center text-muted">{all.length ? 'No messages match. Clear the search or choose All.' : 'No messages have been sent yet. They appear here as soon as an alert fires.'}</p>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_18.5rem]">
          <div>
            {groups.map((g) => (
              <section key={g.label} className="mb-7" aria-label={g.label}>
                <h2 className="mb-2 text-sm font-semibold text-muted">{g.label}</h2>
                <ul className="panel divide-y divide-line overflow-hidden">
                  {g.items.map((m) => (
                    <li key={m.sms_id}>
                      <button type="button" aria-pressed={selected?.sms_id === m.sms_id} onClick={() => choose(m)}
                        className={`flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors ${selected?.sms_id === m.sms_id ? 'bg-river-soft shadow-[inset_3px_0_0_#0E7490]' : 'hover:bg-ground'}`}>
                        <span className="w-12 shrink-0 text-sm tabular-nums text-muted">{clock(m.created_at)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{title(m.body)}</span>
                          <span className="block truncate text-sm text-muted">{m.farmer_name} · {m.phone_number}{m.acknowledged_at && (m.reply_outcome === 'COULD_NOT'
                            ? <span className="ml-2 font-semibold text-warn">Farmer could not act</span>
                            : <span className="ml-2 font-semibold text-ok">Farmer replied OK</span>)}</span>
                        </span>
                        <StatusBadge value={m.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <aside className="no-print hidden lg:block" aria-label="Selected message">
            <div className="sticky top-8">
              {selected && <><PhoneScreen message={selected} /><p className="mt-3 text-center text-sm text-muted">{smsLength(selected.body).chars} characters · sent through <StatusBadge value={selected.provider} /></p></>}
            </div>
          </aside>
        </div>
      )}
      {sheet && selected && (
        <Drawer title={selected.farmer_name} subtitle={`${selected.phone_number} · ${selected.status.toLowerCase()}`} onClose={() => setSheet(false)}>
          <PhoneScreen message={selected} />
        </Drawer>
      )}
    </>
  )
}
