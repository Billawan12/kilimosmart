import DataTable from '../components/DataTable'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { sms } from '../sampleData'

export default function SmsLog() {
  return (
    <>
      <PageHeader title="SMS log">Every alert message the system has tried to send.</PageHeader>
      <SampleNotice />
      <DataTable
        caption="SMS messages sent to farmers"
        rows={sms}
        columns={[
          { key: 'at', label: 'When' },
          { key: 'to', label: 'Farmer phone' },
          { key: 'body', label: 'Message' },
          { key: 'provider', label: 'Sent through', render: (r) => <StatusBadge value={r.provider} /> },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]}
      />
    </>
  )
}
