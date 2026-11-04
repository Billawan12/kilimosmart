import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'

export default function AccessRequests() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const toast = useToast()

  const load = useCallback(() => api.accessRequests().then(setRows).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  async function act(row, kind) {
    setBusyId(row.user_id); setError('');
    try {
      if (kind === 'approve') await api.approveRequest(row.user_id)
      else await api.rejectRequest(row.user_id)
      toast(kind === 'approve' ? `${row.full_name} can now sign in.` : `Request from ${row.full_name} removed.`)
      await load()
    } catch (e) { setError(e.message) }
    setBusyId(null)
  }

  return (
    <>
      <PageHeader title="Access requests">Buyers who asked for an account. A buyer can be approved only after confirming their email address. Reject removes the request.</PageHeader>
      {error && <p role="alert" className="mb-4 rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm font-semibold text-critical">{error}</p>}
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Buyer access requests waiting for approval</caption>
          <thead><tr className="border-b-2 border-ink/80">{['Name', 'Email', 'Email confirmed', 'Decision'].map((h) => <th key={h} scope="col" className="px-4 py-3 text-[13px] font-semibold text-muted">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows === null && !error && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">Loading…</td></tr>}
            {rows && rows.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">No requests are waiting.</td></tr>}
            {rows && rows.map((r) => (
              <tr key={r.user_id}>
                <td className="px-4 py-3 font-semibold">{r.full_name}</td>
                <td className="px-4 py-3">{r.email}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.email_verified ? 'bg-ok-soft text-ok' : 'bg-gold-soft text-warn'}`}>{r.email_verified ? 'Confirmed' : 'Not yet'}</span></td>
                <td className="px-4 py-3"><div className="flex gap-2">
                  <button type="button" className="btn-primary" disabled={busyId === r.user_id || !r.email_verified} title={r.email_verified ? undefined : 'The buyer must confirm their email first'} onClick={() => act(r, 'approve')}>Approve</button>
                  <button type="button" className="btn-quiet" disabled={busyId === r.user_id} onClick={() => act(r, 'reject')}>Reject</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
