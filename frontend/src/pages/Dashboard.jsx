import DataTable from '../components/DataTable'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { listings, nodes, sms } from '../sampleData'

const FARMERS_TOTAL = 20 // matches the seed data

export default function Dashboard() {
  const activeNodes = nodes.filter((n) => n.status === 'ACTIVE').length
  const available = listings.filter((l) => l.status === 'AVAILABLE').length
  const stats = [
    ['Farmers registered', FARMERS_TOTAL],
    ['Field nodes active', `${activeNodes} of ${nodes.length}`],
    ['SMS alerts in the last day', sms.filter((m) => m.at.startsWith('Today')).length],
    ['Listings available', available],
  ]
  return (
    <>
      <PageHeader title="Overview">What needs attention in your cooperative today.</PageHeader>
      <SampleNotice />

      <dl className="panel grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        {stats.map(([label, value]) => (
          <div key={label} className="border-b border-line px-5 py-4 sm:border-b-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8" aria-labelledby="recent-alerts">
        <h2 id="recent-alerts" className="mb-3 text-lg font-bold">Recent alerts</h2>
        <DataTable
          caption="Most recent SMS alerts"
          rows={sms.slice(0, 3)}
          columns={[
            { key: 'at', label: 'When' },
            { key: 'to', label: 'Farmer phone' },
            { key: 'body', label: 'Message' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
          ]}
        />
      </section>

      <section className="mt-8" aria-labelledby="node-status">
        <h2 id="node-status" className="mb-3 text-lg font-bold">Field node status</h2>
        <DataTable
          caption="Latest simulated reading for each field node"
          rows={nodes}
          columns={[
            { key: 'uid', label: 'Node' },
            { key: 'crop', label: 'Crop' },
            {
              key: 'moisture', label: 'Soil moisture', align: 'right',
              render: (r) => (
                <>
                  {r.moisture} %
                  {r.crop === 'Sorghum' && r.moisture < 20 && <span className="ml-2 text-xs font-semibold text-critical">Below alert level</span>}
                </>
              ),
            },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
            { key: 'seen', label: 'Last reading' },
          ]}
        />
      </section>
    </>
  )
}
