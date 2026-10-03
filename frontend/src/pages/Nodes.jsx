import DataTable from '../components/DataTable'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { nodes } from '../sampleData'

export default function Nodes() {
  return (
    <>
      <PageHeader title="Field nodes">Each node sends readings for one farmer’s field. In this prototype the readings come from a simulator.</PageHeader>
      <SampleNotice />
      <DataTable
        caption="Field nodes and their latest simulated reading"
        rows={nodes}
        columns={[
          { key: 'uid', label: 'Node' },
          { key: 'farmer', label: 'Farmer' },
          { key: 'crop', label: 'Crop' },
          { key: 'moisture', label: 'Soil moisture', align: 'right', render: (r) => `${r.moisture} %` },
          { key: 'temp', label: 'Temperature', align: 'right', render: (r) => `${r.temp} °C` },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]}
      />
    </>
  )
}
