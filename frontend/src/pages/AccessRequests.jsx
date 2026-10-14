import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import PageHeader from '../components/PageHeader'

export default function AccessRequests() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [note, setNote] = useState('')

  const load = useCallback(() => api.accessRequests().then(setRows).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  async function act(row, kind) {
    setBusyId(row.user_id); setError(''); setNote('')
    try {
      if (kind === 'approve') await api.approveRequest(row.user_id)
      else await api.rejectRequest(row.user_id)
      setNote(kind === 'approve' ? `${row.full_name} can now sign in.` : `Request from ${row.full_name} removed.`)
      await load()
    } catch (e) { setError(e.message) }
    setBusyId(null)
  }

  return (
    <>
      <PageHeader title="Access requests">Buyers who asked for an account. Approve to let them sign in, or reject to remove the request.</PageHeader>
      {error && <p role="alert" className="mb-4 rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm font-semibold text-critical">{error}</p>}
      {note && <p role="status" className="mb-4 rounded-md border border-ok/40 bg-ok-soft px-3 py-2 text-sm font-semibold text-ok">{note}</p>}
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">Buyer access requests waiting for approval</caption>
          <thead><tr className="border-b-2 border-ink/80">{['Name', 'Email', 'Decision'].map((h) => <th key={h} scope="col" className="px-4 py-3 text-[13px] font-semibold text-muted">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows === null && !error && <tr><td colSpan={3} className="px-4 py-8 text-center text-muted">Loading…</td></tr>}
            {rows && rows.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-muted">No requests are waiting.</td></tr>}
            {rows && rows.map((r) => (
              <tr key={r.user_id}>
                <td className="px-4 py-3 font-semibold">{r.full_name}</td>
                <td className="px-4 py-3">{r.email}</td>
                <td className="px-4 py-3"><div className="flex gap-2">
                  <button type="button" className="btn-primary" disabled={busyId === r.user_id} onClick={() => act(r, 'approve')}>Approve</button>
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
