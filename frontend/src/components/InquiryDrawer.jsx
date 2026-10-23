import { useState } from 'react'
import { api } from '../api/client'
import { apiErrors, kg } from '../utils'
import Drawer from './Drawer'
import Field from './Field'
import Notice from './Notice'
import { useToast } from './Toast'

/** A buyer asks the cooperative about one listing. The cooperative replies by email. */
export default function InquiryDrawer({ offer, onClose, onSent }) {
  const toast = useToast()
  const [message, setMessage] = useState('')
  const [volume, setVolume] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(ev) {
    ev.preventDefault()
    const e = {}
    if (!message.trim()) e.message = 'Write a short message for the cooperative.'
    if (volume !== '' && (Number.isNaN(Number(volume)) || Number(volume) <= 0)) e.volume_kg = 'Enter an amount in kilograms, or leave it empty.'
    else if (volume !== '' && Number(volume) > offer.volume_kg) e.volume_kg = `Ask for no more than the ${kg(offer.volume_kg)} available.`
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.inquire(offer.listing_id, { message: message.trim(), ...(volume !== '' ? { volume_kg: Number(volume) } : {}) })
      toast(`Question sent to ${offer.cooperative_name}.`)
      onSent?.(); onClose()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }

  return (
    <Drawer title="Ask about this offer" subtitle={`${offer.crop_name} from ${offer.cooperative_name}`} onClose={onClose}>
      <p className="panel px-4 py-3 text-sm"><span className="font-semibold">{kg(offer.volume_kg)}</span> available at <span className="font-semibold">{offer.asking_price_ssp_per_kg.toLocaleString('en-US')} SSP per kg</span> · {offer.county_name}, {offer.state_name}</p>
      <form onSubmit={send} noValidate className="mt-6 grid gap-5" aria-label="Ask about this offer">
        {formError && <Notice>{formError}</Notice>}
        <Field label="How much would you like?" name="volume_kg" value={volume} onChange={(e) => setVolume(e.target.value)} error={errors.volume_kg} inputMode="decimal" hint={`In kilograms. Optional. Up to ${kg(offer.volume_kg)}.`} autoComplete="off" />
        <Field label="Your message" error={errors.message} hint={`${message.length} of 500 characters.`}>
          {(p) => <textarea {...p} rows={5} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="For example: when could this be ready for collection, and is the price negotiable?" />}
        </Field>
        <p className="text-sm text-muted">The cooperative will see your name and email address and reply by email. Farmers’ details are never shared with you.</p>
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send question'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Drawer>
  )
}
