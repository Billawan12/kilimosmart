import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import DrillPanel from '../components/DrillPanel'
import NodeTrend from '../components/NodeTrend'
import MoistureGauge, { moistureState } from '../components/MoistureGauge'
import Field from '../components/Field'
import Notice from '../components/Notice'
import { useToast } from '../components/Toast'
import PageHeader from '../components/PageHeader'
import ReadingsPanel from '../components/ReadingsPanel'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { ago, apiErrors } from '../utils'

const UID = /^[A-Z0-9][A-Z0-9-]{2,49}$/
const BLANK = { device_uid: '', farmer_id: '', crop_code: '', site_name: '' }

export default function Nodes() {
  const { data: rows, error, loading, reload } = useLoad(() => api.nodes(), [])
  const { data: farmers } = useLoad(() => api.farmers({ limit: 200 }), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const { data: rules } = useLoad(() => api.rules(), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const toast = useToast()
  const [secret, setSecret] = useState(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState(null)
  const [drilling, setDrilling] = useState(null)
  const [covering, setCovering] = useState(null)
  const [picked, setPicked] = useState([])
  const [coverError, setCoverError] = useState('')
  const [unit, setUnit] = useState('')
  const { data: cov } = useLoad(() => api.coverage(unit === '' || Number(unit) < 0 ? undefined : Number(unit)), [unit, rows])
  async function openCover(n) {
    setCoverError(''); setCovering(n); setPicked([])
    try { const r = await api.nodeFarmers(n.node_id); setPicked(r.covered.map((c) => c.farmer_id)) } catch (e) { setCoverError(e.message) }
  }
  async function saveCover() {
    setCoverError('')
    try { await api.setNodeFarmers(covering.node_id, picked); toast('Coverage saved.'); setCovering(null); reload() } catch (e) { setCoverError(apiErrors(e).message) }
  }
  const [params, setParams] = useSearchParams()
  const wantedNode = Number(params.get('node')) || null
  useEffect(() => {
    if (wantedNode && rows) { const n = rows.find((r) => r.node_id === wantedNode); if (n) setViewing(n); params.delete('node'); setParams(params, { replace: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedNode, rows])

  const set = (k) => (e) => setForm({ ...form, [k]: k === 'device_uid' ? e.target.value.toUpperCase() : e.target.value })
  const open = () => { setForm({ ...BLANK }); setErrors({}); setFormError(''); setPageError('') }

  function check() {
    const e = {}
    if (!UID.test(form.device_uid.trim())) e.device_uid = 'Use 3 to 50 capital letters, digits or hyphens, for example NODE-JUBA-SORG-002.'
    if (!form.farmer_id) e.farmer_id = 'Choose a farmer.'
    if (!form.crop_code) e.crop_code = 'Choose a crop.'
    return e
  }

  async function save(ev) {
    ev.preventDefault()
    const e = check()
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const r = await api.createNode({ device_uid: form.device_uid.trim(), farmer_id: Number(form.farmer_id), crop_code: form.crop_code, ...(form.site_name.trim() ? { site_name: form.site_name.trim() } : {}) })
      setSecret({ device_uid: r.device_uid, node_key: r.node_key }); setCopied(false)
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  async function act(fn, success) { setPageError('')
    try { const r = await fn(); if (success) toast(success); reload(); return r } catch (err) { setPageError(err.message) }
  }
  async function newKey(row) {
    if (!window.confirm(`Make a new key for ${row.device_uid}? The old key stops working at once.`)) return
    const r = await act(() => api.rotateNodeKey(row.node_id))
    if (r) { setSecret({ device_uid: r.device_uid, node_key: r.node_key }); setCopied(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(secret.node_key); setCopied(true) } catch { setCopied(false) }
  }

  const limitFor = (crop) => (rules || []).find((r) => r.crop_code === crop && r.metric === 'SOIL_MOISTURE' && r.operator === 'LT' && r.is_active && r.severity === 'CRITICAL')?.threshold ?? null
  const SILENT_MS = 24 * 3600 * 1000
  const silent = (n) => n.status === 'ACTIVE' && (!n.last_reading_at || Date.now() - new Date(n.last_reading_at).getTime() > SILENT_MS)

  return (
    <>
      <PageHeader title="Field nodes" actions={<button type="button" className="btn-primary" onClick={open}>Register node</button>}>
        Each node belongs to one farmer and one crop, and sends readings with its own secret key. Choose Readings to see its moisture and temperature history.
      </PageHeader>
      <Notice>{pageError || error}</Notice>

      {loading && !rows ? <p className="text-muted">Loading…</p> : (rows || []).length === 0 ? (
        <div className="panel px-6 py-14 text-center">
          <p className="font-display text-xl font-bold">No field nodes yet</p>
          <p className="mx-auto mt-2 max-w-md text-muted">A node sits in a farmer’s field and sends soil readings. Register one and it gets a secret key, shown once, for the simulator or real hardware.</p>
          <button type="button" className="btn-primary mt-5" onClick={open}>Register the first node</button>
        </div>
      ) : (
        <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))]">
          {rows.map((r, i) => {
            const limit = limitFor(r.crop_code)
            const st = moistureState(r.last_soil_moisture_percentage, limit)
            const off = r.status !== 'ACTIVE'
            return (
              <li key={r.node_id} className={`panel flex flex-col p-5 ${off ? 'bg-ground' : ''}`}>
                <div className="flex gap-4">
                  <MoistureGauge value={off ? null : r.last_soil_moisture_percentage} limit={limit} delay={i * 80} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-xl font-bold leading-tight">{r.crop_name}</h2>
                      {off ? <StatusBadge value="INACTIVE" /> : silent(r) ? <StatusBadge value="WARNING" /> : null}
                    </div>
                    <p className="text-sm text-muted">{r.farmer_name} · {r.county_name}</p>
                    {(r.site_name || (r.covered_farmers || 0) > 0) && <p className="text-sm text-muted">{r.site_name}{r.site_name && (r.covered_farmers || 0) > 0 ? ' · ' : ''}{(r.covered_farmers || 0) > 0 && `also covers ${r.covered_farmers} ${r.covered_farmers === 1 ? 'farmer' : 'farmers'}`}</p>}
                    {off ? (
                      <p className="mt-3 text-sm text-muted">Switched off. It will not send readings until you set it active.</p>
                    ) : r.last_reading_at ? (
                      <>
                        <p className="figure-num mt-3 text-[2rem] leading-none">{r.last_soil_moisture_percentage}<span className="ml-0.5 text-lg font-semibold text-muted">%</span></p>
                        <p className={`mt-1 text-sm font-semibold ${st.key === 'low' ? 'text-critical' : st.key === 'near' ? 'text-warn' : 'text-muted'}`}>{st.word}</p>
                        <p className="mt-2 text-sm text-muted">{r.last_ambient_temperature_c} °C · {silent(r) ? 'silent, last heard ' : ''}{ago(r.last_reading_at)}</p>
                      </>
                    ) : (
                      <p className="mt-3 text-sm text-muted">No readings yet.</p>
                    )}
                    <p className="mt-2 font-mono text-[11px] text-muted">{r.device_uid}</p>
                    {!off && r.last_reading_at && <NodeTrend nodeId={r.node_id} limit={limit} />}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                  <button type="button" className="btn-primary px-3 py-1.5" onClick={() => setViewing(r)}>Readings<span className="sr-only"> for {r.device_uid}</span></button>
                  <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => openCover(r)}>Who it covers<span className="sr-only"> for {r.device_uid}</span></button>
                  {!off && <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => setDrilling(r)}>Run a drill<span className="sr-only"> on {r.device_uid}</span></button>}
                  <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => act(() => api.updateNode(r.node_id, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), `${r.device_uid} is now ${r.status === 'ACTIVE' ? 'inactive' : 'active'}.`)}>{r.status === 'ACTIVE' ? 'Set inactive' : 'Set active'}<span className="sr-only"> {r.device_uid}</span></button>
                  <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => newKey(r)}>New key<span className="sr-only"> for {r.device_uid}</span></button>
                  <button type="button" className="btn-quiet px-3 py-1.5 text-critical" onClick={() => window.confirm(`Delete ${r.device_uid}?`) && act(() => api.deleteNode(r.node_id), `${r.device_uid} deleted.`)}>Delete<span className="sr-only"> {r.device_uid}</span></button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {cov && (rows || []).length > 0 && (
        <section className="panel mt-6 p-5" aria-label="Coverage and cost">
          <h2 className="section-title">Sharing stations</h2>
          <p className="mt-1 text-sm text-muted">One station in a shared spot can look after several nearby farmers, so each farmer does not need their own sensor. Choose Who it covers on a node to add farmers to it.</p>
          <p className="mt-3 font-semibold">{`${cov.farmers_covered} of ${cov.farmers} farmers are covered by ${cov.active_stations} active ${cov.active_stations === 1 ? 'station' : 'stations'}.`}</p>
          {cov.farmers_per_station !== null && <p className="text-sm text-muted">{`${cov.farmers_per_station} farmers per station`}</p>}
          <Field label="Cost of one sensor (optional)" type="number" min="0" step="any" value={unit} onChange={(e) => setUnit(e.target.value)} hint="Type the price you were quoted, in any currency. The system does not know sensor prices, so it never guesses one." inputMode="decimal" />
          {cov.cost_one_per_farmer !== null && (
            <div className="mt-3 space-y-1 text-sm">
              <p>{`One sensor for every farmer: ${cov.cost_one_per_farmer.toLocaleString('en-US')}`}</p>
              <p>{`Shared stations: ${cov.cost_shared_stations.toLocaleString('en-US')}`}</p>
              <p className="font-semibold">{`Difference: ${cov.saving.toLocaleString('en-US')}`}</p>
            </div>
          )}
        </section>
      )}

      {covering && (
        <Drawer title={`Who ${covering.device_uid} covers`} subtitle={`${covering.farmer_name} hosts this station. Farmers you add also get its alerts.`} onClose={() => setCovering(null)}>
          <div className="grid gap-4">
            <Notice>{coverError}</Notice>
            <Field label="Station name (optional)" value={covering.site_name || ''} maxLength={80} onChange={(e) => setCovering({ ...covering, site_name: e.target.value })} hint="For example: Gudele market field." />
            <ul className="divide-y divide-line rounded-lg border border-line">
              {(farmers || []).filter((f) => f.farmer_id !== covering.farmer_id && (f.cooperative_id === undefined || covering.cooperative_id === undefined || f.cooperative_id === covering.cooperative_id)).map((f) => (
                <li key={f.farmer_id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm"><input type="checkbox" checked={picked.includes(f.farmer_id)} onChange={(e) => setPicked(e.target.checked ? [...picked, f.farmer_id] : picked.filter((x) => x !== f.farmer_id))} />{f.full_name}<span className="ml-auto text-muted">{f.county_name}</span></label></li>
              ))}
            </ul>
            <div className="flex gap-3">
              <button type="button" className="btn-primary" onClick={async () => { try { await api.updateNode(covering.node_id, { site_name: (covering.site_name || '').trim() }) } catch (e) { setCoverError(e.message); return } saveCover() }}>Save</button>
              <button type="button" className="btn-quiet" onClick={() => setCovering(null)}>Cancel</button>
            </div>
          </div>
        </Drawer>
      )}

      {drilling && <DrillPanel node={drilling} onClose={() => setDrilling(null)} onDone={reload} />}

      {viewing && (
        <Drawer wide title={`Readings for ${viewing.device_uid}`} subtitle={`${viewing.farmer_name} · ${viewing.crop_name} · ${viewing.county_name}. These readings are simulated.`} onClose={() => setViewing(null)}>
          <ReadingsPanel node={viewing} embedded />
        </Drawer>
      )}

      {form && (
        <Drawer title="Register a field node" subtitle="One node belongs to one farmer and one crop." onClose={() => setForm(null)}>
          <form onSubmit={save} noValidate className="grid gap-5" aria-label="Register node">
            {formError && <Notice>{formError}</Notice>}
            <Field label="Device ID" name="device_uid" value={form.device_uid} onChange={set('device_uid')} error={errors.device_uid} hint="For example NODE-JUBA-SORG-002." autoComplete="off" />
            <Field label="Farmer" error={errors.farmer_id}>
              {(p) => <select {...p} value={form.farmer_id} onChange={set('farmer_id')}><option value="">Choose…</option>{(farmers || []).map((f) => <option key={f.farmer_id} value={f.farmer_id}>{f.full_name}</option>)}</select>}
            </Field>
            <Field label="Crop" error={errors.crop_code}>
              {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
            </Field>
            <Field label="Station name (optional)" value={form.site_name} maxLength={80} onChange={set('site_name')} error={errors.site_name} hint="For example: Gudele market field." />
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Register node'}</button>
              <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </form>
        </Drawer>
      )}

      {secret && (
        <Drawer locked title="Save this key now" subtitle={`The secret key for ${secret.device_uid}`} onClose={() => setSecret(null)}>
          <p className="text-[15px] leading-relaxed">This is the only time the key is shown. The system keeps only a scrambled copy, so it cannot show it again. Put it in the simulator’s settings.</p>
          <p className="mt-4 break-all rounded-xl border border-line bg-surface p-4 font-mono text-sm" data-testid="node-key">{secret.node_key}</p>
          <div className="mt-4 flex gap-3">
            <button type="button" className="btn-primary" onClick={copy}>{copied ? 'Copied' : 'Copy key'}</button>
            <button type="button" className="btn-quiet" onClick={() => setSecret(null)}>I have saved it</button>
          </div>
        </Drawer>
      )}
    </>
  )
}
