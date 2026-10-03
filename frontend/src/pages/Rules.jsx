import DataTable from '../components/DataTable'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { rules } from '../sampleData'

export default function Rules() {
  return (
    <>
      <PageHeader title="Alert rules">
        A rule sends an SMS when a reading crosses its limit. The same reading always gives the same result.
      </PageHeader>
      <SampleNotice />
      <DataTable
        caption="Alert rules by crop"
        rows={rules}
        columns={[
          { key: 'crop', label: 'Crop' },
          { key: 'metric', label: 'Condition', render: (r) => `${r.metric} ${r.test}` },
          { key: 'severity', label: 'Severity', render: (r) => <StatusBadge value={r.severity} /> },
          { key: 'template', label: 'Message template' },
          { key: 'active', label: 'In use', render: (r) => (r.active ? 'Yes' : 'No') },
        ]}
      />
    </>
  )
}
