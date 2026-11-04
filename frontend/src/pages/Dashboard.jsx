import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import NodeTrend from '../components/NodeTrend'
import MoistureGauge, { moistureState } from '../components/MoistureGauge'
import Notice from '../components/Notice'
import SkyHero, { skyFor } from '../components/SkyHero'
import PhoneScreen from '../components/PhoneScreen'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { ago, greeting, plural, when } from '../utils'
import { locale } from '../i18n'

const SILENT_HOURS = 24
const today = () => new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
const hoursSince = (ts) => (ts ? (Date.now() - new Date(ts).getTime()) / 3600000 : Infinity)
/** "KILIMOSMART: Soil moisture low (19.8%). Irrigate..." becomes "Soil moisture low (19.8%)". */
const alertTitle = (body) => (body.replace(/^KILIMOSMART:\s*/, '').split(/\.\s/)[0] || body).replace(/\.$/, '')

function NodeCard({ n, limit, index, stamp }) {
  const silent = n.status === 'ACTIVE' && hoursSince(n.last_reading_at) > SILENT_HOURS
  const st = moistureState(n.last_soil_moisture_percentage, limit)
  const tone = st.key === 'low' ? 'text-critical' : st.key === 'near' ? 'text-warn' : 'text-muted'
  return (
    <article className="panel flex gap-4 p-4" aria-label={`${n.crop_name}, ${n.farmer_name}`}>
      <MoistureGauge value={n.last_soil_moisture_percentage} limit={limit} delay={index * 90} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-xl font-bold leading-tight">{n.crop_name}</h3>
          {n.status !== 'ACTIVE' ? <StatusBadge value={n.status} /> : silent ? <StatusBadge value="WARNING" /> : null}
        </div>
        <p className="text-sm text-muted">{n.farmer_name} · {n.county_name}</p>
        {n.last_reading_at ? (
          <>
            <p className="figure-num mt-3 text-[2rem] leading-none">{n.last_soil_moisture_percentage}<span className="ml-0.5 text-lg font-semibold text-muted">%</span></p>
            <p className={`mt-1 text-sm font-semibold ${tone}`}>{st.word}</p>
            <p className="mt-2 text-sm text-muted">{n.last_ambient_temperature_c} °C · {silent ? `silent, last heard ${ago(n.last_reading_at)}` : ago(n.last_reading_at)}</p>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted">This node has not sent a reading yet.</p>
        )}
        <p className="mt-2 font-mono text-[11px] text-muted">{n.device_uid}</p>
        {n.last_reading_at && <NodeTrend nodeId={n.node_id} limit={limit} stamp={stamp} />}
      </div>
    </article>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const admin = user.role === 'ADMIN'
  const { data: o, error, reload: reloadOverview } = useLoad(() => api.overview(), [])
  const { data: nodes, reload: reloadNodes } = useLoad(() => api.nodes(), [])
  const { data: rules } = useLoad(() => api.rules(), [])
  const { data: access } = useLoad(() => (admin ? api.accessRequests() : Promise.resolve([])), [admin])
  const [picked, setPicked] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [fresh, setFresh] = useState(() => new Set())
  const [announce, setAnnounce] = useState('')
  const seen = useRef(null)

  // Refresh every 30 seconds while the tab is open and visible, so the gauges and alerts stay current.
  const refresh = () => { reloadOverview(); reloadNodes() }
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) refresh() }, 30000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (o) setUpdatedAt(new Date()) }, [o])
  // Alerts that were not there on the last refresh slide in and are announced to screen readers.
  useEffect(() => {
    if (!o) return
    const ids = new Set(o.recent_sms.map((m) => m.sms_id))
    if (seen.current) {
      const added = o.recent_sms.filter((m) => !seen.current.has(m.sms_id))
      if (added.length) {
        setFresh(new Set(added.map((m) => m.sms_id)))
        setAnnounce(`New alert for ${added[0].farmer_name}: ${alertTitle(added[0].body)}`)
        setPicked(null)
      }
    }
    seen.current = ids
  }, [o])

  const limitFor = (crop) => (rules || []).find((r) => r.crop_code === crop && r.metric === 'SOIL_MOISTURE' && r.operator === 'LT' && r.is_active && r.severity === 'CRITICAL')?.threshold
    ?? (rules || []).find((r) => r.crop_code === crop && r.metric === 'SOIL_MOISTURE' && r.operator === 'LT' && r.is_active)?.threshold ?? null

  const list = nodes || []
  const reporting = list.filter((n) => n.status === 'ACTIVE' && hoursSince(n.last_reading_at) <= SILENT_HOURS).length
  const active = list.filter((n) => n.status === 'ACTIVE').length
  const low = list.filter((n) => moistureState(n.last_soil_moisture_percentage, limitFor(n.crop_code)).key === 'low').length
  const sms = o?.recent_sms || []
  const shown = sms.find((s) => s.sms_id === picked) || sms[0]
  const counties = [...new Set(list.map((n) => n.county_name))]
  const waiting = (access || []).length

  const summary = !o ? 'Loading the latest readings…'
    : active === 0 ? 'No field nodes are registered yet.'
    : low > 0 ? `${plural(low, 'field is', 'fields are')} drier than ${low === 1 ? 'its' : 'their'} alert limit. ${plural(o.alerts_24h, 'alert', 'alerts')} sent in the last 24 hours.`
    : reporting < active ? `${plural(active - reporting, 'node has', 'nodes have')} gone quiet. Check power and connection.`
    : `All ${active} nodes are reporting and no field is below its limit.`

  return (
    <>
      <SkyHero mode={skyFor(new Date(), new URLSearchParams(window.location.search).get('sky'))}>
        <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-inherit sm:text-4xl">{greeting()}</h1>
        <p className="mt-1.5 text-[15px] opacity-90">{admin ? 'All cooperatives' : user.cooperative_name || 'Your cooperative'} · {today()}</p>
        <p className="mt-5 flex max-w-xl items-start gap-3 text-lg font-semibold leading-snug">
          <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/70 ${low > 0 ? 'bg-critical' : reporting < active ? 'bg-gold' : 'bg-ok'}`} />
          {summary}
        </p>
      </SkyHero>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      <Notice>{error}</Notice>

      {admin && waiting > 0 && (
        <Link to="/app/access" className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-gold/40 bg-gold-soft px-5 py-3 text-sm font-semibold text-warn hover:border-gold">
          <span>{`${plural(waiting, 'buyer is', 'buyers are')} waiting for you to approve their access.`}</span>
          <span className="underline underline-offset-4">Review requests</span>
        </Link>
      )}

      <StatStrip
        items={[
          { label: 'Farmers', value: o?.farmers ?? '–' },
          { label: 'Field nodes reporting', value: o ? `${reporting} of ${active}` : '–', note: o && active - reporting > 0 ? `${active - reporting} silent for over a day` : 'None silent' },
          { label: 'Alerts, last 24 hours', value: o?.alerts_24h ?? '–' },
          { label: 'SMS sent, last 24 hours', value: o?.sms_24h ?? '–' },
          { label: 'Listings available', value: o?.listings_available ?? '–' },
        ]}
      />

      <section aria-labelledby="fields" className="mt-10">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 id="fields" className="section-title">Fields right now</h2>
            <p className="mt-1 text-sm text-muted">Soil moisture from each node. The dashed mark on the tube is where that crop’s alert limit sits. Readings are simulated.</p>
          </div>
          <div className="shrink-0 text-right text-sm">
            <button type="button" onClick={refresh} className="font-semibold text-river underline underline-offset-4">Refresh now</button>
            <p className="mt-0.5 text-muted">{updatedAt ? `Updated ${updatedAt.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
          </div>
        </div>
        {list.length === 0 ? (
          <p className="panel px-5 py-10 text-center text-muted">No field nodes yet. Register one under Field nodes and its readings will appear here.</p>
        ) : (
          counties.map((c) => (
            <div key={c} className="mb-6">
              {admin && <h3 className="mb-2 text-sm font-semibold text-muted">{c} County</h3>}
              <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))]">
                {list.filter((n) => n.county_name === c).map((n, i) => <NodeCard key={n.node_id} n={n} limit={limitFor(n.crop_code)} index={i} stamp={updatedAt?.getTime()} />)}
              </div>
            </div>
          ))
        )}
      </section>

      <section aria-labelledby="alerts" className="mt-6 grid gap-8 lg:grid-cols-[1fr_18rem]">
        <div>
          <h2 id="alerts" className="section-title">Recent alerts</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Choose an alert to see it as the farmer’s phone showed it.</p>
          {sms.length === 0 ? (
            <p className="panel px-5 py-10 text-center text-muted">No alerts have been sent. When a reading crosses a limit, the message to the farmer appears here.</p>
          ) : (
            <ul className="panel divide-y divide-line overflow-hidden">
              {sms.map((s) => {
                const on = s.sms_id === shown?.sms_id
                return (
                  <li key={s.sms_id}>
                    <button type="button" aria-pressed={on} onClick={() => setPicked(s.sms_id)}
                      className={`flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors ${fresh.has(s.sms_id) ? 'alert-new ' : ''}${on ? 'bg-river-soft shadow-[inset_4px_0_0_#0E7490]' : 'hover:bg-ground/70'}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{alertTitle(s.body)}</span>
                        <span className="block text-sm text-muted">{s.farmer_name} · {ago(s.created_at)}<span className="sr-only">, {when(s.created_at)}</span></span>
                      </span>
                      <StatusBadge value={s.status} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm"><Link to="/app/sms" className="font-semibold text-river underline underline-offset-4">See every message in the SMS log</Link><Link to="/app/nodes" className="font-semibold text-river underline underline-offset-4">Manage field nodes</Link></p>
        </div>
        <div className="lg:pt-14"><PhoneScreen message={shown} /></div>
      </section>
    </>
  )
}
