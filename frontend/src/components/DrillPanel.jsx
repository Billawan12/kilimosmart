import { useState } from 'react'
import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import Drawer from './Drawer'
import Notice from './Notice'
import PhoneScreen from './PhoneScreen'

const LABEL = {
  NORMAL: ['Healthy field', 'Everything in range. No alert should be sent.'],
  DRY_SPELL: ['Dry spell', 'Soil moisture drops below this crop’s limit.'],
  HEAT_WAVE: ['Heat wave', 'Temperature rises above this crop’s limit.'],
  LOW_NUTRIENTS: ['Low nutrients', 'The nutrient index drops below this crop’s limit.'],
}

/** Sends one simulated reading through the real pipeline and shows exactly what happened. */
export default function DrillPanel({ node, onClose, onDone }) {
  const { data: scenarios } = useLoad(() => api.drillScenarios(), [])
  const [pick, setPick] = useState('DRY_SPELL')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  async function run() {
    setBusy(true); setError(''); setResult(null)
    try { setResult(await api.drill(node.node_id, pick)); onDone?.() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  const sent = result?.alerts || []

  return (
    <Drawer title="Run a field drill" subtitle={`${node.crop_name}, ${node.farmer_name} · ${node.device_uid}`} onClose={onClose}>
      <p className="text-ink">A drill sends one simulated reading for this field through the same path a real reading takes: it is saved, checked against the alert rules, and any alert is texted to the farmer.</p>
      <p className="mt-3 rounded-md border border-gold/40 bg-gold-soft px-3 py-2 text-sm text-warn">If text sending is switched on for real, the farmer’s phone will receive the message. Only run drills on a farmer who has agreed to receive a test message.</p>

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-semibold">What should happen in the field?</legend>
        <div className="grid gap-2">
          {(scenarios || []).map((s) => (
            <label key={s.scenario} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${pick === s.scenario ? 'border-river bg-river-soft' : 'border-line bg-surface hover:border-river/50'}`}>
              <input type="radio" name="scenario" value={s.scenario} checked={pick === s.scenario} onChange={() => setPick(s.scenario)} className="mt-1 h-4 w-4" />
              <span><span className="block font-semibold">{LABEL[s.scenario]?.[0] || s.scenario}</span><span className="block text-sm text-muted">{LABEL[s.scenario]?.[1] || s.description}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <button type="button" className="btn-primary mt-5" onClick={run} disabled={busy || !scenarios}>{busy ? 'Sending…' : 'Run drill'}</button>
      <div className="mt-5"><Notice>{error}</Notice></div>

      {result && (
        <section className="mt-8" aria-live="polite" aria-labelledby="drill-result">
          <h3 id="drill-result" className="section-title">What happened</h3>
          <ol className="mt-3 grid gap-2 text-sm">
            <li className="panel px-4 py-3"><span className="font-semibold">1. Reading saved.</span> Soil moisture {result.soil_moisture_percentage}%, {result.ambient_temperature_c} °C, nutrient index {result.agronomic_index}.</li>
            <li className="panel px-4 py-3"><span className="font-semibold">2. Rules checked.</span> {sent.length ? `${sent.length === 1 ? 'One rule' : `${sent.length} rules`} broke.` : result.held_back_by_cooldown ? 'A rule broke, but it already sent this farmer an alert recently, so it was held back.' : 'No rule broke.'}</li>
            <li className="panel px-4 py-3"><span className="font-semibold">3. Alert {sent.length ? 'sent' : 'not sent'}.</span> {sent.length ? "The farmer was texted. It is now in the SMS log." : 'Nothing was texted.'}</li>
          </ol>
          {sent.map((a) => (
            <div key={a.sms_id} className="mt-5"><PhoneScreen message={{ body: a.body, created_at: new Date().toISOString(), farmer_name: node.farmer_name, status: a.sms_status }} /></div>
          ))}
          <p className="mt-4 text-sm text-muted">The gauge on the Field nodes page has already moved to the new reading.</p>
        </section>
      )}
    </Drawer>
  )
}
