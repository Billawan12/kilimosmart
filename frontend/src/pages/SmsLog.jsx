import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { when } from '../utils'

export default function SmsLog() {
  const { data: rows, error, loading } = useLoad(() => api.sms(), [])
  const columns = [
    { key: 'created_at', label: 'When', render: (r) => when(r.created_at) },
    { key: 'farmer_name', label: 'Farmer' },
    { key: 'phone_number', label: 'Phone' },
    { key: 'body', label: 'Message' },
    { key: 'provider', label: 'Sent through', render: (r) => <StatusBadge value={r.provider} /> },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ]
  return (
    <>
      <PageHeader title="SMS log">Every message the system sends to a farmer, with its status.</PageHeader>
      <Notice>{error}</Notice>
      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="SMS messages sent" columns={columns} rows={rows || []} rowKey={(r) => r.sms_id} empty="No messages have been sent yet. They appear here as soon as an alert fires." />}
    </>
  )
}
