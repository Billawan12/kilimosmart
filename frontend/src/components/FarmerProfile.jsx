import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { ago } from '../utils'
import Drawer from './Drawer'
import Icon from './Icon'
import { moistureState } from './MoistureGauge'
import StatusBadge from './StatusBadge'

const LANG = { en: 'English', jba: 'Juba Arabic' }
const title = (body) => (body.replace(/^KILIMOSMART:\s*/, '').split(/\.\s/)[0] || body).replace(/\.$/, '')

/** Everything about one farmer in one place: how to reach them, their fields and the alerts they have received. */
export default function FarmerProfile({ farmer, onClose, onEdit }) {
  const { data: nodes } = useLoad(() => api.nodes(), [])
  const { data: rules } = useLoad(() => api.rules(), [])
  const { data: sms } = useLoad(() => api.sms(), [])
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
          <p className="text-sm text-muted">Receives alerts in {LANG[farmer.preferred_language] || farmer.preferred_language}</p>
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
