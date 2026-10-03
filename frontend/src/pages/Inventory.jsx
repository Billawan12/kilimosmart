import { useState } from 'react'
import DataTable from '../components/DataTable'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { formatKg, listings } from '../sampleData'

export default function Inventory() {
  const [county, setCounty] = useState('')
  const [crop, setCrop] = useState('')
  const rows = listings.filter((l) => (!county || l.county === county) && (!crop || l.crop === crop))
  const availableKg = rows.filter((l) => l.status === 'AVAILABLE').reduce((sum, l) => sum + l.volumeKg, 0)

  return (
    <>
      <PageHeader title="Inventory">Pooled harvest offered by cooperatives. Filter by county and crop.</PageHeader>
      <SampleNotice />

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="county" className="mb-1 block text-sm font-semibold">County</label>
          <select id="county" className="input" value={county} onChange={(e) => setCounty(e.target.value)}>
            <option value="">All counties</option>
            <option>Juba</option>
            <option>Bor</option>
          </select>
        </div>
        <div>
          <label htmlFor="crop" className="mb-1 block text-sm font-semibold">Crop</label>
          <select id="crop" className="input" value={crop} onChange={(e) => setCrop(e.target.value)}>
            <option value="">All crops</option>
            <option>Sorghum</option>
            <option>Groundnut</option>
          </select>
        </div>
        <p className="pb-2 text-sm text-muted" aria-live="polite">
          {formatKg(availableKg)} kg available in this view
        </p>
      </div>

      <DataTable
        caption="Cooperative listings by county and crop"
        rows={rows}
        empty="No listings match these filters. Choose another county or crop."
        columns={[
          { key: 'cooperative', label: 'Cooperative' },
          { key: 'county', label: 'County' },
          { key: 'crop', label: 'Crop' },
          { key: 'volumeKg', label: 'Volume (kg)', align: 'right', render: (r) => formatKg(r.volumeKg) },
          { key: 'price', label: 'Price (SSP per kg)', align: 'right', render: (r) => formatKg(r.price) },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]}
      />
    </>
  )
}
