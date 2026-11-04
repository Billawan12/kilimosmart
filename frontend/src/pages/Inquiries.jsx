import { useState } from 'react'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import { api } from '../api/client'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { ago, kg, ssp } from '../utils'

const mailto = (q) => {
  const subject = `About your ${q.crop_name} listing on KilimoSmart`
  const body = `Hello ${q.buyer_name},\n\nThank you for your question about ${kg(q.listing_volume_kg)} of ${q.crop_name} at ${ssp(q.asking_price_ssp_per_kg)} per kg.\n\n`
  return `mailto:${q.buyer_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

function Choice({ value, onChange, options }) {
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${value === v ? 'border-night bg-night text-white' : 'border-line bg-surface hover:border-river/60 hover:bg-river-soft'}`}>{label}</button>
      ))}
    </div>
  )
}

function Decide({ q, kind, onClose, onDone }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const accept = kind === 'accept'
  async function send(ev) {
    ev.preventDefault()
    setBusy(true); setError('')
    try {
      await (accept ? api.acceptInquiry : api.declineInquiry)(q.inquiry_id, reason.trim())
      toast(accept ? `Offer accepted. The listing is reserved for ${q.buyer_name}.` : `Offer declined. ${q.buyer_name} was told by email.`)
      onDone(); onClose()
    } catch (e) { setError(e.message) }
    setBusy(false)
  }
  return (
    <Drawer title={accept ? 'Accept this offer' : 'Decline this offer'} subtitle={`${q.crop_name} · ${q.buyer_name}`} onClose={onClose}>
      <form onSubmit={send} className="grid gap-5" aria-label={accept ? 'Accept this offer' : 'Decline this offer'}>
        <Notice>{error}</Notice>
        <p className="text-sm text-muted">{accept ? 'The listing will be marked reserved so no other buyer can ask about it. The buyer is told by email.' : 'The buyer is told by email. The listing stays open for other buyers.'}</p>
        <Field label={accept ? 'Note for the buyer (optional)' : 'Reason (optional)'} hint={`${reason.length} of 200 characters.`}>
          {(p) => <textarea {...p} rows={4} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={accept ? 'For example: collection from the cooperative store on Friday.' : 'For example: this stock is already promised.'} />}
        </Field>
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Sending…' : accept ? 'Accept offer' : 'Decline offer'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Drawer>
  )
}

const DECISION = { ACCEPTED: ['Accepted', 'bg-ok-soft text-ok'], DECLINED: ['Declined', 'bg-critical-soft text-critical'] }

export default function Inquiries() {
  const { user } = useAuth()
  const buyer = user.role === 'BUYER'
  const toast = useToast()
  const { data: rows, error, loading, reload } = useLoad(() => api.inquiries(), [])
  const [show, setShow] = useState('NEW')
  const [busy, setBusy] = useState(null)
  const [deciding, setDeciding] = useState(null)
  const all = rows || []
  const nNew = all.filter((q) => q.status === 'NEW').length
  const shown = buyer ? all : all.filter((q) => show === 'ALL' || q.status === show)

  async function mark(q, status) {
    setBusy(q.inquiry_id)
    try { await api.updateInquiry(q.inquiry_id, status); toast(status === 'HANDLED' ? 'Marked as handled.' : 'Moved back to new.'); reload() } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }

  return (
    <>
      <PageHeader title={buyer ? 'Your questions' : 'Buyer inquiries'}>
        {buyer ? 'Questions you have sent to cooperatives. They reply to you by email.' : 'Buyers who asked about your listings. Reply by email, then mark the question as handled.'}
      </PageHeader>
      <Notice>{error}</Notice>
      {!buyer && (
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <Choice value={show} onChange={setShow} options={[['NEW', `New (${nNew})`], ['HANDLED', 'Handled'], ['ALL', 'All']]} />
        </div>
      )}
      {loading && !rows ? <p className="text-muted">Loading…</p> : shown.length === 0 ? (
        <p className="panel px-5 py-10 text-center text-muted">
          {buyer ? 'You have not asked about any offers yet. Open the Inventory page and choose “Ask about this”.' : show === 'NEW' ? 'No new questions. Nice and quiet.' : 'Nothing to show here.'}
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.map((q) => (
            <li key={q.inquiry_id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{q.crop_name} · {kg(q.listing_volume_kg)} at {ssp(q.asking_price_ssp_per_kg)} per kg</p>
                  <p className="text-sm text-muted">{buyer ? `${q.cooperative_name}, ${q.county_name}` : `From ${q.buyer_name}`} · {ago(q.created_at)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${q.decision ? DECISION[q.decision][1] : q.status === 'NEW' ? 'bg-gold-soft text-warn' : 'bg-ok-soft text-ok'}`}>{q.decision ? DECISION[q.decision][0] : q.status === 'NEW' ? (buyer ? 'Waiting for a reply' : 'New') : 'Handled'}</span>
              </div>
              {q.volume_kg && <p className="mt-3 text-sm">Would like <span className="font-semibold">{kg(q.volume_kg)}</span></p>}
              <blockquote className="mt-3 whitespace-pre-line rounded-lg bg-ground px-4 py-3 text-sm">{q.message}</blockquote>
              {!buyer && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  {q.status === 'NEW' && <button type="button" className="btn-primary px-3 py-1.5" onClick={() => setDeciding({ q, kind: 'accept' })}>Accept offer<span className="sr-only"> from {q.buyer_name}</span></button>}
                  {q.status === 'NEW' && <button type="button" className="btn-quiet px-3 py-1.5" onClick={() => setDeciding({ q, kind: 'decline' })}>Decline<span className="sr-only"> offer from {q.buyer_name}</span></button>}
                  <a className="btn-quiet px-3 py-1.5" href={mailto(q)}>Reply by email<span className="sr-only"> to {q.buyer_name}</span></a>
                  {!q.decision && <button type="button" className="btn-quiet px-3 py-1.5" disabled={busy === q.inquiry_id} onClick={() => mark(q, q.status === 'NEW' ? 'HANDLED' : 'NEW')}>{q.status === 'NEW' ? 'Mark handled' : 'Move back to new'}</button>}
                  <span className="text-sm text-muted">{q.buyer_email}</span>
                </div>
              )}
              {!buyer && q.decision && <p className="mt-3 text-sm"><span className="font-semibold">{q.decision === 'ACCEPTED' ? 'You accepted this offer.' : 'You declined this offer.'}</span>{q.decision_reason ? ` ${q.decision_reason}` : ''}</p>}
              {buyer && q.decision && <p className="mt-3 text-sm"><span className="font-semibold">{q.decision === 'ACCEPTED' ? 'Accepted by the cooperative.' : 'Declined by the cooperative.'}</span>{q.decision_reason ? ` ${q.decision_reason}` : ''}{q.decision === 'ACCEPTED' ? ' They will contact you by email.' : ''}</p>}
              {buyer && !q.decision && q.listing_status !== 'AVAILABLE' && <p className="mt-3 text-sm text-muted">This offer is now {q.listing_status.toLowerCase()}.</p>}
            </li>
          ))}
        </ul>
      )}
      {deciding && <Decide q={deciding.q} kind={deciding.kind} onClose={() => setDeciding(null)} onDone={reload} />}
    </>
  )
}
