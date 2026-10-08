import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useLoad } from '../hooks/useLoad'
import { when } from '../utils'

export default function RejectedReadings() {
  const { data: rows, error, loading } = useLoad(() => api.rejections(), [])
  const columns = [
    { key: 'created_at', label: 'When', render: (r) => when(r.created_at) },
    { key: 'reason', label: 'Why it was refused', render: (r) => <span className="font-semibold">{r.reason}</span> },
    { key: 'raw_body', label: 'What was received', render: (r) => <code className="block max-w-md break-all text-xs text-muted">{r.raw_body || '(empty)'}</code> },
  ]
  return (
    <>
      <PageHeader title="Rejected readings">Readings the system refused, with the reason. Secret keys are never stored here.</PageHeader>
      <Notice>{error}</Notice>
      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Rejected readings" columns={columns} rows={rows || []} rowKey={(r) => r.rejection_id} empty="No readings have been refused." />}
    </>
  )
}
