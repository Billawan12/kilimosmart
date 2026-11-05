import { useState } from 'react'
import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, smsLength } from '../utils'
import Drawer from './Drawer'
import Field from './Field'
import Notice from './Notice'
import PhoneScreen from './PhoneScreen'
import { useToast } from './Toast'

/** Shows who would get a text and what it says first. Nothing is sent until the person confirms. kind is 'demand' or 'prices'. */
export default function BroadcastDrawer({ kind, request, admin, onClose, onDone }) {
  const toast = useToast()
  const { data: coops } = useLoad(() => (admin ? api.cooperatives() : Promise.resolve([])), [admin])
  const [coop, setCoop] = useState('')
  const [plan, setPlan] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const demand = kind === 'demand'

  async function call(preview) {
    if (admin && !coop) return setErr('Choose a cooperative.')
    setErr(''); setBusy(true)
    const body = { preview, ...(admin ? { cooperative_id: Number(coop) } : {}), ...(demand ? { request_id: request.request_id } : {}) }
    try {
      const r = await (demand ? api.demandText(body) : api.priceText(body))
      if (preview) setPlan(r)
      else { toast(`${r.sent} ${r.sent === 1 ? 'text' : 'texts'} sent${r.failed ? `, ${r.failed} failed` : ''}.`); onDone?.(); onClose() }
    } catch (e) { setErr(apiErrors(e).message); setPlan(null) }
    setBusy(false)
  }
  const len = plan?.sample ? smsLength(plan.sample) : null

  return (
    <Drawer title={demand ? 'Tell farmers about this request' : 'Send the weekly price text'} subtitle={demand ? 'A short text to farmers who grow this crop. The buyer is not named.' : 'The latest local prices, sent to farmers who turned the weekly text on.'} onClose={onClose}>
      <div className="grid gap-5">
        <Notice>{err}</Notice>
        {admin && <Field label="Cooperative">{(p) => <select {...p} value={coop} onChange={(e) => { setCoop(e.target.value); setPlan(null) }}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}</Field>}
        {!plan ? (
          <div><button type="button" className="btn-primary" disabled={busy} onClick={() => call(true)}>{busy ? 'Checking…' : 'See who would get it'}</button></div>
        ) : plan.recipients === 0 ? (
          <p className="rounded-lg bg-ground px-4 py-3 text-sm">No one would get this text. {demand ? 'Farmers must grow this crop, have texts on, and not have texted STOP. A farmer is also never sent the same request twice.' : 'Farmers must have the weekly text turned on, not have texted STOP, and not have had one in the last six days.'}</p>
        ) : (
          <>
            <p className="text-sm font-semibold">{plan.recipients === 1 ? '1 farmer would get this text.' : `${plan.recipients} farmers would get this text.`}</p>
            <PhoneScreen message={{ body: plan.sample, created_at: new Date().toISOString() }} caption="Preview in English" />
            {len && <p className={`text-center text-sm ${len.parts > 1 ? 'font-semibold text-warn' : 'text-muted'}`}>{len.chars} characters · {len.parts} text message{len.parts === 1 ? '' : 's'}</p>}
            <p className="text-sm text-muted">Farmers who chose Arabic get the Arabic version. Nothing has been sent yet.</p>
            <div className="flex gap-3"><button type="button" className="btn-primary" disabled={busy} onClick={() => call(false)}>{busy ? 'Sending…' : `Send to ${plan.recipients}`}</button><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button></div>
          </>
        )}
      </div>
    </Drawer>
  )
}
