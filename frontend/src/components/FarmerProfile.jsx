import { useState } from 'react'
import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { ago, apiErrors } from '../utils'
import Drawer from './Drawer'
import Icon from './Icon'
import { moistureState } from './MoistureGauge'
import StatusBadge from './StatusBadge'

const LANG = { en: 'English', ar: 'Arabic' }
const title = (body) => (body.replace(/^KILIMOSMART:\s*/, '').split(/\.\s/)[0] || body).replace(/\.$/, '')

/** Everything about one farmer in one place: how to reach them, their fields and the alerts they have received. */
export default function FarmerProfile({ farmer, onClose, onEdit }) {
  const { data: nodes } = useLoad(() => api.nodes(), [])
  const { data: rules } = useLoad(() => api.rules(), [])
  const { data: sms } = useLoad(() => api.sms(), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: plantings, reload: reloadPlantings } = useLoad(() => api.plantings(farmer.farmer_id), [farmer.farmer_id])
  const [plan, setPlan] = useState({ crop_code: '', planted_on: '' })
  const [planError, setPlanError] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  async function savePlanting(ev) {
    ev.preventDefault(); setPlanError('')
    if (!plan.crop_code) return setPlanError('Choose a crop.')
    if (!plan.planted_on) return setPlanError('Enter the planting date.')
    if (plan.planted_on > today) return setPlanError('The planting date cannot be in the future.')
    try { await api.setPlanting({ farmer_id: farmer.farmer_id, crop_code: plan.crop_code, planted_on: plan.planted_on }); setPlan({ crop_code: '', planted_on: '' }); reloadPlantings() } catch (e) { setPlanError(apiErrors(e).message) }
  }
  async function removePlanting(id) { setPlanError(''); try { await api.deletePlanting(id); reloadPlantings() } catch (e) { setPlanError(e.message) } }
  const mine = (nodes || []).filter((n) => n.farmer_id === farmer.farmer_id)
  const msgs = (sms || []).filter((m) => m.phone_number === farmer.phone_number)
  const limitFor = (crop) => (rules || []).find((r) => r.crop_code === crop && r.metric === 'SOIL_MOISTURE' && r.operator === 'LT' && r.is_active)?.threshold ?? null
  const initials = farmer.full_name.split(' ').filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('')

  return (
    <Drawer title={farmer.full_name} subtitle={`${farmer.county_name} County · ${farmer.cooperative_name}`} onClose={onClose}>
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-river-soft font-display text-xl font-bold text-river">{initials}</span>
        <div className="min-w-0">
          <p className="figure-num text-xl">{farmer.phone_number}</p>
          <p className="text-sm text-muted">{farmer.contact_channel === 'CALL' ? 'Alerts go on the call list' : <>Receives alerts in {LANG[farmer.preferred_language] || farmer.preferred_language}</>}{farmer.consent_at ? '' : <> · consent not recorded</>}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={`tel:${farmer.phone_number}`} className="btn-primary inline-flex items-center gap-2"><Icon name="phone" className="h-4 w-4" />Call<span className="sr-only"> {farmer.full_name}</span></a>
        <button type="button" className="btn-quiet" onClick={() => onEdit(farmer)}>Edit details</button>
      </div>

      <h3 className="section-title mt-10">Fields</h3>
      {!nodes ? <p className="mt-2 text-muted">Loading…</p> : mine.length === 0 ? (
        <p className="mt-2 text-muted">No field node is linked to this farmer yet, so no alerts can be sent. Register a node for them on the Field nodes page.</p>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {mine.map((n) => {
            const st = moistureState(n.last_soil_moisture_percentage, limitFor(n.crop_code))
            return (
              <li key={n.node_id} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-semibold">{n.crop_name}</p>
                  {n.last_reading_at ? <p className="figure-num text-lg">{n.last_soil_moisture_percentage}%</p> : <p className="text-sm text-muted">No reading yet</p>}
                </div>
                <p className={`text-sm ${st.key === 'low' ? 'font-semibold text-critical' : 'text-muted'}`}>{n.last_reading_at ? `${st.word}, ${ago(n.last_reading_at)}` : n.device_uid}</p>
              </li>
            )
          })}
        </ul>
      )}

      <h3 className="section-title mt-10">Planting dates</h3>
      <p className="mt-1 text-sm text-muted">With a planting date, the alert level can change as the crop grows, once growth stages are set up on the Alert rules page.</p>
      {(plantings || []).length > 0 && (
        <ul className="panel mt-3 divide-y divide-line">
          {plantings.map((p) => (
            <li key={p.planting_id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div><p className="font-semibold">{p.crop_name}</p><p className="text-sm text-muted">{`Planted ${p.planted_on}, day ${p.days_since_planting}`}</p><p className="text-sm text-muted">{p.stage_name || 'No growth stage is set for this day.'}</p></div>
              <button type="button" className="btn-quiet px-3 py-1" onClick={() => removePlanting(p.planting_id)}>Remove<span className="sr-only"> {p.crop_name}</span></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={savePlanting} noValidate className="mt-3 flex flex-wrap items-end gap-2" aria-label="Add a planting date">
        <label className="text-sm font-semibold">Crop<select className="mt-1 block rounded-lg border border-line bg-surface px-3 py-2" value={plan.crop_code} onChange={(e) => setPlan({ ...plan, crop_code: e.target.value })}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select></label>
        <label className="text-sm font-semibold">Planted on<input type="date" max={today} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-2" value={plan.planted_on} onChange={(e) => setPlan({ ...plan, planted_on: e.target.value })} /></label>
        <button type="submit" className="btn-quiet">Save date</button>
      </form>
      {planError && <p className="mt-1 text-xs font-semibold text-critical">{planError}</p>}

      <h3 className="section-title mt-10">Alerts received</h3>
      {!sms ? <p className="mt-2 text-muted">Loading…</p> : msgs.length === 0 ? (
        <p className="mt-2 text-muted">No alerts have been sent to this farmer yet.</p>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {msgs.slice(0, 8).map((m) => (
            <li key={m.sms_id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0"><p className="truncate font-semibold">{title(m.body)}</p><p className="text-sm text-muted">{ago(m.created_at)}</p></div>
              <StatusBadge value={m.status} />
            </li>
          ))}
        </ul>
      )}
      {msgs.length > 8 && <p className="mt-2 text-sm text-muted">Showing the latest 8 of {msgs.length}. The SMS log has them all.</p>}
    </Drawer>
  )
}
