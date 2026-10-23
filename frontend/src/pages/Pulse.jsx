import { Link } from 'react-router-dom'
import { api } from '../api/client'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'

const TONE = { critical: 'border-critical/40 bg-critical-soft text-critical', warn: 'border-gold/40 bg-gold-soft text-warn', info: 'border-river/30 bg-river-soft text-river' }

export default function Pulse() {
  const { user } = useAuth()
  const { data, error, loading } = useLoad(() => api.pulse(), [])
  const c = data?.counts
  const tiles = c && [
    ['Questions waiting', c.open_questions, c.late_questions ? `${c.late_questions} past 24 hours` : 'None late'],
    ['Reminders due this week', c.tasks_due_this_week, c.overdue_tasks ? `${c.overdue_tasks} overdue` : 'None overdue'],
    ['Buyer inquiries to answer', c.new_inquiries, 'New, not yet handled'],
    ['Critical alerts, 7 days', c.critical_alerts_7d, 'Sent to farmers'],
    ['Silent field nodes', c.silent_nodes, 'No reading for over a day'],
  ]
  return (
    <>
      <PageHeader title="Pulse">
        What needs a person today{user.role === 'ADMIN' ? ', across all cooperatives' : ` at ${user.cooperative_name || 'your cooperative'}`}. Everything here is counted from your records right now.
      </PageHeader>
      <Notice>{error}</Notice>
      {loading && !data ? <p className="text-muted">Loading…</p> : data && (
        <>
          <section aria-labelledby="attn">
            <h2 id="attn" className="mb-3 font-display text-xl font-bold">Needs attention</h2>
            {data.attention.length === 0 ? (
              <p className="panel px-5 py-8 text-center text-muted">All clear. No late questions, overdue reminders, new inquiries or silent nodes.</p>
            ) : (
              <ul className="space-y-2">
                {data.attention.map((a) => (
                  <li key={a.kind}>
                    <Link to={a.href} className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-3 text-sm font-semibold hover:brightness-95 ${TONE[a.level]}`}>
                      <span>{a.text}</span><span className="shrink-0 underline underline-offset-4">Open</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="counts" className="mt-10">
            <h2 id="counts" className="mb-3 font-display text-xl font-bold">The numbers behind it</h2>
            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))]">
              {tiles.map(([l, v, n]) => (
                <div key={l} className="panel px-4 py-3"><p className="text-[13px] text-muted">{l}</p><p className="mt-0.5 font-display text-2xl font-bold">{v}</p><p className="text-xs text-muted">{n}</p></div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  )
}
