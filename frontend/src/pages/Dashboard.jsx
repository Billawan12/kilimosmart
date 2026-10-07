import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { when } from '../utils'

export default function Dashboard() {
  const { user } = useAuth()
  const { data: o, error } = useLoad(() => api.overview(), [])
  const { data: nodes } = useLoad(() => api.nodes(), [])
  const stats = o && [
    ['Farmers', o.farmers],
    ['Field nodes', `${o.nodes_active} of ${o.nodes_total} active`],
    ['Alerts, last 24 hours', o.alerts_24h],
    ['SMS sent, last 24 hours', o.sms_24h],
    ['Listings available', o.listings_available],
  ]
  const nodeCols = [
    { key: 'device_uid', label: 'Device', render: (r) => <span className="font-mono text-xs font-semibold">{r.device_uid}</span> },
    { key: 'farmer_name', label: 'Farmer' },
    { key: 'crop_name', label: 'Crop' },
    { key: 'reading', label: 'Latest reading', render: (r) => (r.last_reading_at ? `${r.last_soil_moisture_percentage}% moisture, ${r.last_ambient_temperature_c} °C` : 'No readings yet') },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ]
  const smsCols = [
    { key: 'created_at', label: 'When', render: (r) => when(r.created_at) },
    { key: 'farmer_name', label: 'Farmer' },
    { key: 'body', label: 'Message' },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ]
  return (
    <>
      <PageHeader title="Overview">
        {user.role === 'ADMIN' ? 'What is happening across all cooperatives.' : `What is happening in ${user.cooperative_name || 'your cooperative'}.`}
      </PageHeader>
      <Notice>{error}</Notice>
      <section aria-label="Key figures" className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {(stats || []).map(([label, value]) => (
          <div key={label} className="panel p-4"><p className="text-sm font-semibold text-muted">{label}</p><p className="mt-1 font-display text-3xl font-bold">{value}</p></div>
        ))}
      </section>
      <h2 className="mb-3 text-lg font-semibold">Field nodes</h2>
      <div className="mb-8"><DataTable caption="Field node status" columns={nodeCols} rows={nodes || []} rowKey={(r) => r.node_id} empty="No field nodes registered yet." /></div>
      <h2 className="mb-3 text-lg font-semibold">Recent alerts</h2>
      <DataTable caption="Most recent SMS alerts" columns={smsCols} rows={o?.recent_sms || []} rowKey={(r) => r.sms_id} empty="No alerts have been sent yet." />
    </>
  )
}
