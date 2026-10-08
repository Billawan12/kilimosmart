import { useState } from 'react'
import { api } from '../api/client'
import DataTable from '../components/DataTable'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import ReadingsPanel from '../components/ReadingsPanel'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, when } from '../utils'

const UID = /^[A-Z0-9][A-Z0-9-]{2,49}$/
const BLANK = { device_uid: '', farmer_id: '', crop_code: '' }

export default function Nodes() {
  const { data: rows, error, loading, reload } = useLoad(() => api.nodes(), [])
  const { data: farmers } = useLoad(() => api.farmers({ limit: 200 }), [])
  const { data: crops } = useLoad(() => api.crops(), [])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const [note, setNote] = useState('')
  const [secret, setSecret] = useState(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState(null)

  const set = (k) => (e) => setForm({ ...form, [k]: k === 'device_uid' ? e.target.value.toUpperCase() : e.target.value })
  const open = () => { setForm({ ...BLANK }); setErrors({}); setFormError(''); setNote(''); setPageError('') }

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
      const r = await api.createNode({ device_uid: form.device_uid.trim(), farmer_id: Number(form.farmer_id), crop_code: form.crop_code })
      setSecret({ device_uid: r.device_uid, node_key: r.node_key }); setCopied(false)
      setForm(null); reload()
    } catch (err) {
      const r = apiErrors(err)
      setErrors(r.fields); setFormError(r.message)
    }
    setBusy(false)
  }

  async function act(fn, success) {
    setNote(''); setPageError('')
    try { const r = await fn(); if (success) setNote(success); reload(); return r } catch (err) { setPageError(err.message) }
  }
  async function newKey(row) {
    if (!window.confirm(`Make a new key for ${row.device_uid}? The old key stops working at once.`)) return
    const r = await act(() => api.rotateNodeKey(row.node_id))
    if (r) { setSecret({ device_uid: r.device_uid, node_key: r.node_key }); setCopied(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(secret.node_key); setCopied(true) } catch { setCopied(false) }
  }

  const latest = (r) => r.last_reading_at
    ? `${r.last_soil_moisture_percentage}% moisture, ${r.last_ambient_temperature_c} °C (${when(r.last_reading_at)})`
    : 'No readings yet'
  const columns = [
    { key: 'device_uid', label: 'Device', render: (r) => <span className="font-mono text-xs font-semibold">{r.device_uid}</span> },
    { key: 'farmer_name', label: 'Farmer' },
    { key: 'crop_name', label: 'Crop' },
    { key: 'county_name', label: 'County' },
    { key: 'last', label: 'Latest reading', render: latest },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
    { key: 'actions', label: 'Actions', render: (r) => (
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-quiet px-3 py-1" onClick={() => setViewing(viewing?.node_id === r.node_id ? null : r)}>Readings<span className="sr-only"> for {r.device_uid}</span></button>
        <button type="button" className="btn-quiet px-3 py-1" onClick={() => act(() => api.updateNode(r.node_id, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), `${r.device_uid} is now ${r.status === 'ACTIVE' ? 'inactive' : 'active'}.`)}>{r.status === 'ACTIVE' ? 'Set inactive' : 'Set active'}<span className="sr-only"> {r.device_uid}</span></button>
        <button type="button" className="btn-quiet px-3 py-1" onClick={() => newKey(r)}>New key<span className="sr-only"> for {r.device_uid}</span></button>
        <button type="button" className="btn-quiet px-3 py-1 text-critical" onClick={() => window.confirm(`Delete ${r.device_uid}?`) && act(() => api.deleteNode(r.node_id), `${r.device_uid} deleted.`)}>Delete<span className="sr-only"> {r.device_uid}</span></button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Field nodes" actions={<button type="button" className="btn-primary" onClick={open}>Register node</button>}>
        Each node belongs to one farmer and one crop, and sends readings with its own secret key.
      </PageHeader>
      <Notice kind="ok">{note}</Notice>
      <Notice>{pageError || error}</Notice>

      {secret && (
        <section className="panel mb-6 border-warn p-5" aria-labelledby="key-title">
          <h2 id="key-title" className="text-lg font-semibold">Save this key now</h2>
          <p className="mt-1 text-sm">This is the only time the key for <strong>{secret.device_uid}</strong> is shown. The system keeps only a scrambled copy, so it cannot show it again. Put it in the simulator’s settings.</p>
          <p className="mt-3 break-all rounded-md border border-line bg-ground p-3 font-mono text-sm" data-testid="node-key">{secret.node_key}</p>
          <div className="mt-3 flex gap-3">
            <button type="button" className="btn-primary" onClick={copy}>{copied ? 'Copied' : 'Copy key'}</button>
            <button type="button" className="btn-quiet" onClick={() => setSecret(null)}>I have saved it</button>
          </div>
        </section>
      )}

      {viewing && <ReadingsPanel node={viewing} onClose={() => setViewing(null)} />}

      {form && (
        <form onSubmit={save} noValidate className="panel mb-6 grid gap-4 p-5 sm:grid-cols-3" aria-label="Register node">
          <h2 className="text-lg font-semibold sm:col-span-3">Register a field node</h2>
          {formError && <div className="sm:col-span-3"><Notice>{formError}</Notice></div>}
          <Field label="Device ID" name="device_uid" value={form.device_uid} onChange={set('device_uid')} error={errors.device_uid} hint="For example NODE-JUBA-SORG-002." autoComplete="off" />
          <Field label="Farmer" error={errors.farmer_id}>
            {(p) => <select {...p} value={form.farmer_id} onChange={set('farmer_id')}><option value="">Choose…</option>{(farmers || []).map((f) => <option key={f.farmer_id} value={f.farmer_id}>{f.full_name}</option>)}</select>}
          </Field>
          <Field label="Crop" error={errors.crop_code}>
            {(p) => <select {...p} value={form.crop_code} onChange={set('crop_code')}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
          </Field>
          <div className="flex gap-3 sm:col-span-3">
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Register node'}</button>
            <button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {loading && !rows ? <p className="text-muted">Loading…</p> : <DataTable caption="Field nodes" columns={columns} rows={rows || []} rowKey={(r) => r.node_id} empty="No field nodes registered yet." />}
    </>
  )
}
