import { useState } from 'react'
import { api } from '../api/client'
import InquiryDrawer from '../components/InquiryDrawer'
import Notice from '../components/Notice'
import SavedAlerts from '../components/SavedAlerts'
import PriceTrend from '../components/PriceTrend'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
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

/** Where each seller's price sits between the cheapest and the dearest offer for this crop. */
function PriceScale({ offers, code }) {
  const prices = offers.map((o) => o.asking_price_ssp_per_kg)
  const lo = Math.min(...prices), hi = Math.max(...prices)
  if (offers.length < 2) return <p className="text-sm text-muted">One cooperative is selling this crop, so there is nothing to compare yet.</p>
  const pos = (v) => (hi === lo ? 50 : 6 + ((v - lo) / (hi - lo)) * 88)
  return (
    <div>
      <div className="flex justify-between text-sm"><span><span className="font-semibold">{ssp(lo)}</span> lowest</span><span><span className="font-semibold">{ssp(hi)}</span> highest</span></div>
      <div className="relative mt-3 h-2 rounded-full bg-ground" role="img" aria-label={`Prices per kilogram run from ${ssp(lo)} to ${ssp(hi)} across ${offers.length} offers.`}>
        <div className="absolute inset-y-0 rounded-full opacity-30" style={{ left: `${pos(lo)}%`, right: `${100 - pos(hi)}%`, background: colour(code) }} />
        {offers.map((o) => (
          <span key={o.listing_id} className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${pos(o.asking_price_ssp_per_kg)}%`, background: colour(code) }} />
        ))}
      </div>
    </div>
  )
}

function OfferCard({ o, lowest, many, onAsk }) {
  const reserved = o.status !== 'AVAILABLE'
  const over = lowest && o.asking_price_ssp_per_kg > lowest ? Math.round((o.asking_price_ssp_per_kg / lowest - 1) * 100) : 0
  return (
    <li className={`panel flex flex-col p-5 ${reserved ? 'bg-ground' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{o.cooperative_name}</p>
          <p className="text-sm text-muted">{o.county_name}, {o.state_name}</p>
        </div>
        {reserved ? <StatusBadge value={o.status} /> : many && over === 0 ? <span className="shrink-0 rounded-full bg-ok-soft px-2.5 py-0.5 text-xs font-semibold text-ok">Lowest price</span> : null}
      </div>
      <p className="figure-num mt-5 text-[2rem] leading-none">{ssp(o.asking_price_ssp_per_kg)}<span className="ml-1 font-sans text-sm font-normal text-muted">per kg</span></p>
      {!reserved && over > 0 && <p className="mt-1 text-sm text-muted">{over}% above the lowest price</p>}
      <p className="mt-4 border-t border-line pt-3 text-sm"><span className="font-semibold">{kg(o.volume_kg)}</span> {reserved ? 'is reserved for another buyer' : 'available'}</p>
      {!reserved && <button type="button" className="btn-primary mt-4 self-start px-4 py-2" onClick={() => onAsk(o)}>Ask about this<span className="sr-only"> offer from {o.cooperative_name}</span></button>}
    </li>
  )
}

export default function Inventory() {
  const [county, setCounty] = useState('')
  const [crop, setCrop] = useState('')
  const p = { county_name: county, crop_code: crop }
  const { data: rows, error, loading } = useLoad(() => api.listings(p), [county, crop])
  const { data: regions } = useLoad(() => api.regions(), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: trends } = useLoad(() => api.priceTrend({ days: 90 }), [])
  const [asking, setAsking] = useState(null)

  const all = rows || []
  const open = all.filter((r) => r.status === 'AVAILABLE')
  const total = open.reduce((n, r) => n + r.volume_kg, 0)
  const groups = [...new Set(all.map((r) => r.crop_code))].map((code) => {
    const list = all.filter((r) => r.crop_code === code).sort((a, b) => a.asking_price_ssp_per_kg - b.asking_price_ssp_per_kg)
    const avail = list.filter((r) => r.status === 'AVAILABLE')
    const vol = avail.reduce((n, r) => n + r.volume_kg, 0)
    const avg = vol ? avail.reduce((n, r) => n + r.volume_kg * r.asking_price_ssp_per_kg, 0) / vol : 0
    return { code, name: list[0].crop_name, list, avail, vol, avg }
  })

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

      <SavedAlerts crops={crops} regions={regions} />

      <StatStrip
        label="Market totals"
        items={[
          { label: 'Available volume', value: kg(total) },
          { label: 'Offers open', value: open.length },
          { label: 'Cooperatives selling', value: new Set(open.map((r) => r.cooperative_name)).size },
        ]}
      />

      {loading && !rows && <p className="mt-8 text-muted">Loading…</p>}
      {rows && groups.length === 0 && <p className="panel mt-8 px-5 py-10 text-center text-muted">Nothing is for sale with this choice right now. Try All counties or All crops.</p>}

      {groups.map((g) => (
        <section key={g.code} aria-labelledby={`crop-${g.code}`} className="mt-12">
          <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
            <div>
              <h2 id={`crop-${g.code}`} className="section-title flex items-center gap-3"><i aria-hidden="true" className="h-3.5 w-3.5 rounded-full" style={{ background: colour(g.code) }} />{g.name}</h2>
              <p className="mt-1 text-sm text-muted">
                {g.vol ? <><span className="font-semibold text-ink">{kg(g.vol)}</span> available from {new Set(g.avail.map((r) => r.cooperative_name)).size} {new Set(g.avail.map((r) => r.cooperative_name)).size === 1 ? 'cooperative' : 'cooperatives'}, average {ssp(g.avg)} per kg.</> : 'Nothing is available right now.'}
              </p>
            </div>
            <div className="grid gap-3">
              {g.avail.length > 0 && <div className="panel px-4 py-3"><PriceScale offers={g.avail} code={g.code} /></div>}
              {trends && <div className="panel px-4 py-3"><p className="mb-2 text-sm font-semibold">Price over time</p><PriceTrend points={trends.find((t) => t.crop_code === g.code)?.points} color={colour(g.code)} /></div>}
            </div>
          </div>
          <ul className="mt-5 grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))]">
            {g.list.map((o) => <OfferCard key={o.listing_id} o={o} lowest={g.avail[0]?.asking_price_ssp_per_kg} many={g.avail.length > 1} onAsk={setAsking} />)}
          </ul>
        </section>
      ))}
      <p className="mt-10 text-sm text-muted">Use “Ask about this” to send the cooperative a question. It replies to you by email.</p>
      {asking && <InquiryDrawer offer={asking} onClose={() => setAsking(null)} />}
    </>
  )
}
