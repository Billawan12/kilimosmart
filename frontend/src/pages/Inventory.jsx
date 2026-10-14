import { useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { greeting, kg, ssp } from '../utils'

const CROP_COLOUR = { SORGHUM: '#B7791F', GROUNDNUT: '#8B3A1F' }
const colour = (code) => CROP_COLOUR[code] || '#0E7490'

function Choice({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-semibold text-muted">{label}</span>
      {[{ value: '', label: 'All' }, ...options].map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${value === o.value ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-river/60 hover:bg-river-soft'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function Inventory() {
  const { user } = useAuth()
  const [county, setCounty] = useState('')
  const [crop, setCrop] = useState('')
  const p = { county_name: county, crop_code: crop }
  const { data: rows, error, loading } = useLoad(() => api.listings(p), [county, crop])
  const { data: summary } = useLoad(() => api.listingSummary(p), [county, crop])
  const { data: regions } = useLoad(() => api.regions(), [])
  const { data: crops } = useLoad(() => api.crops(), [])

  const total = (summary || []).reduce((n, s) => n + s.total_volume_kg, 0)
  const biggest = Math.max(1, ...(summary || []).map((s) => s.total_volume_kg))
  const listings = (summary || []).reduce((n, s) => n + s.listing_count, 0)

  const columns = [
    { key: 'crop_name', label: 'Crop', render: (r) => <span className="inline-flex items-center gap-2 font-semibold"><i aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: colour(r.crop_code) }} />{r.crop_name}</span> },
    { key: 'county_name', label: 'County', render: (r) => `${r.county_name}, ${r.state_name}` },
    { key: 'cooperative_name', label: 'Cooperative' },
    { key: 'volume_kg', label: 'Volume', align: 'right', render: (r) => kg(r.volume_kg) },
    { key: 'asking_price_ssp_per_kg', label: 'Price per kg', align: 'right', render: (r) => <span className="font-semibold">{ssp(r.asking_price_ssp_per_kg)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ]

  return (
    <>
      <PageHeader title={greeting()}>
        Here is what the cooperatives are offering. Prices are in South Sudanese pounds per kilogram. Farmers’ phone numbers are never shown to buyers.
      </PageHeader>
      <Notice>{error}</Notice>

      <div className="mb-8 grid gap-3">
        <Choice label="County" value={county} onChange={setCounty} options={(regions || []).map((r) => ({ value: r.county_name, label: r.county_name }))} />
        <Choice label="Crop" value={crop} onChange={setCrop} options={(crops || []).map((c) => ({ value: c.crop_code, label: c.crop_name }))} />
      </div>

      <StatStrip
        label="Market totals"
        items={[
          { label: 'Available volume', value: kg(total) },
          { label: 'Listings', value: listings },
          { label: 'Cooperatives selling', value: new Set((rows || []).map((r) => r.cooperative_name)).size },
        ]}
      />

      <section aria-labelledby="board" className="mt-10">
        <h2 id="board" className="section-title">Volume and price by county and crop</h2>
        <p className="mb-4 mt-1 text-sm text-muted">The longest bar is the largest supply on offer. The price is the average asking price, weighted by volume.</p>
        {summary && summary.length === 0 ? (
          <p className="panel px-5 py-10 text-center text-muted">Nothing is available for this choice right now. Try All counties or All crops.</p>
        ) : (
          <ul className="panel divide-y divide-line">
            {(summary || []).map((s) => (
              <li key={`${s.county_name}-${s.crop_code}`} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[11rem_1fr_9rem]">
                <p className="font-display text-lg font-bold leading-tight">{s.crop_name}<span className="block font-sans text-sm font-normal text-muted">{s.county_name} · {s.listing_count} {s.listing_count === 1 ? 'listing' : 'listings'}</span></p>
                <div className="flex items-center gap-3">
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-ground" aria-hidden="true"><div className="h-full rounded-full" style={{ width: `${Math.max(4, (s.total_volume_kg / biggest) * 100)}%`, background: colour(s.crop_code) }} /></div>
                  <span className="figure-num w-24 shrink-0 text-right text-lg">{kg(s.total_volume_kg)}</span>
                </div>
                <p className="text-sm text-muted md:text-right"><span className="figure-num text-lg text-ink">{ssp(s.average_price_ssp_per_kg)}</span> per kg</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="all" className="mt-10">
        <h2 id="all" className="section-title mb-4">Every listing</h2>
        {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Listings available to buyers" columns={columns} rows={rows || []} rowKey={(r) => r.listing_id} empty="No listings match your choice." />}
      </section>
      <p className="mt-6 text-sm text-muted">Signed in as {user.full_name}. To buy, contact the cooperative named on the listing.</p>
    </>
  )
}
