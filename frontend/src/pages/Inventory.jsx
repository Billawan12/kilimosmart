import { useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { kg, ssp } from '../utils'

export default function Inventory() {
  const [county, setCounty] = useState('')
  const [crop, setCrop] = useState('')
  const p = { county_name: county, crop_code: crop }
  const { data: rows, error, loading } = useLoad(() => api.listings(p), [county, crop])
  const { data: summary } = useLoad(() => api.listingSummary(p), [county, crop])
  const { data: regions } = useLoad(() => api.regions(), [])
  const { data: crops } = useLoad(() => api.crops(), [])

  const columns = [
    { key: 'crop_name', label: 'Crop', render: (r) => <span className="font-semibold">{r.crop_name}</span> },
    { key: 'county_name', label: 'County', render: (r) => `${r.county_name}, ${r.state_name}` },
    { key: 'cooperative_name', label: 'Cooperative' },
    { key: 'volume_kg', label: 'Volume', align: 'right', render: (r) => kg(r.volume_kg) },
    { key: 'asking_price_ssp_per_kg', label: 'Price per kg', align: 'right', render: (r) => ssp(r.asking_price_ssp_per_kg) },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ]

  return (
    <>
      <PageHeader title="Inventory">
        Crops that cooperatives offer for sale. Prices are in South Sudanese pounds per kilogram. Farmers’ phone numbers are never shown.
      </PageHeader>
      <Notice>{error}</Notice>

      <div className="mb-6 grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label="County">
          {(f) => <select {...f} value={county} onChange={(e) => setCounty(e.target.value)}><option value="">All counties</option>{(regions || []).map((r) => <option key={r.county_name} value={r.county_name}>{r.county_name}</option>)}</select>}
        </Field>
        <Field label="Crop">
          {(f) => <select {...f} value={crop} onChange={(e) => setCrop(e.target.value)}><option value="">All crops</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
        </Field>
      </div>

      <section aria-label="Available volume" className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(summary || []).map((s) => (
          <div key={`${s.county_name}-${s.crop_code}`} className="panel p-4">
            <p className="text-sm font-semibold text-muted">{s.county_name} · {s.crop_name}</p>
            <p className="mt-1 font-display text-3xl font-bold">{kg(s.total_volume_kg)}</p>
            <p className="mt-1 text-sm text-muted">{s.listing_count} {s.listing_count === 1 ? 'listing' : 'listings'} · average {ssp(s.average_price_ssp_per_kg)} per kg</p>
          </div>
        ))}
        {summary && summary.length === 0 && <p className="text-muted">Nothing is available for this choice right now.</p>}
      </section>

      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Listings available to buyers" columns={columns} rows={rows || []} rowKey={(r) => r.listing_id} empty="No listings match your choice." />}
    </>
  )
}
