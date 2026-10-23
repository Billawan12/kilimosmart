import { useMemo, useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Icon from '../components/Icon'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { ago, when } from '../utils'

// Each event in plain words, and which group it belongs to.
const EVENTS = {
  login_ok: ['Signed in', 'access'], login_failed: ['Failed sign-in', 'access'], login_locked: ['Sign-in blocked after repeated failures', 'access'],
  register_requested: ['Access requested', 'access'], register_limited: ['Too many access requests from one address', 'access'],
  access_approved: ['Access approved', 'access'], access_rejected: ['Access request rejected', 'access'],
  ingest_limited: ['Node requests slowed down after repeated refusals', 'operations'],
  drill_run: ['Field drill run', 'operations'], node_key_rotated: ['Node key replaced', 'operations'],
  rule_created: ['Alert rule added', 'operations'], rule_updated: ['Alert rule changed', 'operations'],
  inquiry_sent: ['Buyer question sent', 'market'], inquiry_handled: ['Buyer question marked handled', 'market'], inquiry_new: ['Buyer question reopened', 'market'],
}
const GROUPS = [['', 'Everything'], ['WARNING', 'Warnings'], ['access', 'Sign-ins and access'], ['operations', 'Operations'], ['market', 'Market']]
const label = (a) => EVENTS[a]?.[0] || a.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())

export default function AuditTrail() {
  const { data: rows, error, loading, reload } = useLoad(() => api.audit({ limit: 500 }), [])
  const [group, setGroup] = useState('')
  const all = rows || []
  const shown = useMemo(() => all.filter((r) => !group || (group === 'WARNING' ? r.level === 'WARNING' : EVENTS[r.action]?.[1] === group)), [all, group])
  const dayAgo = Date.now() - 86400000
  const recent = all.filter((r) => new Date(r.created_at.replace(' ', 'T') + 'Z').getTime() > dayAgo)

  const columns = [
    { key: 'created_at', label: 'When', render: (r) => <span title={when(r.created_at)}>{ago(r.created_at)}</span> },
    { key: 'action', label: 'Event', render: (r) => <span className="font-semibold">{label(r.action)}</span> },
    { key: 'level', label: 'Level', render: (r) => <StatusBadge value={r.level} /> },
    { key: 'detail', label: 'Details', render: (r) => <span className="break-all font-mono text-xs text-muted">{r.detail || '–'}</span> },
  ]
  return (
    <>
      <PageHeader title="Audit trail" actions={<button type="button" className="btn-quiet no-print inline-flex items-center gap-2" onClick={() => window.print()}><Icon name="print" className="h-4 w-4" />Print</button>}>
        Who signed in, what was approved and what was changed. Passwords, tokens and node keys are never recorded here.
      </PageHeader>
      <Notice>{error}</Notice>
      <StatStrip label="Last 24 hours" items={[
        { label: 'Events', value: recent.length },
        { label: 'Warnings', value: recent.filter((r) => r.level === 'WARNING').length, note: recent.some((r) => r.level === 'WARNING') ? 'Worth a look' : 'None' },
        { label: 'Failed sign-ins', value: recent.filter((r) => r.action === 'login_failed').length },
        { label: 'Drills run', value: recent.filter((r) => r.action === 'drill_run').length },
      ]} />
      <div className="no-print mb-4 mt-8 flex flex-wrap items-center gap-2" role="group" aria-label="Show">
        {GROUPS.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={group === v} onClick={() => setGroup(v)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${group === v ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-river/60 hover:bg-river-soft'}`}>{l}</button>
        ))}
        <button type="button" className="btn-quiet ml-auto px-3 py-1.5" onClick={reload}>Refresh</button>
      </div>
      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Audit trail, newest first" columns={columns} rows={shown} rowKey={(r) => r.audit_id} empty="No events match." />}
      <p className="mt-4 text-sm text-muted">Showing the latest {all.length} events. The newest 5,000 are kept.</p>
    </>
  )
}
