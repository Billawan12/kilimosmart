import { useState } from 'react'
import { api } from '../api/client'
import Drawer from '../components/Drawer'
import Field from '../components/Field'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { apiErrors, kg, ssp, when } from '../utils'

const STATE = { PENDING: 'Waiting for the cooperative', CONFIRMED: 'Confirmed', DECLINED: 'Declined', EXPIRED: 'Lapsed', CANCELLED: 'Cancelled' }
const TONE = { PENDING: 'bg-gold-soft text-warn', CONFIRMED: 'bg-river-soft text-river', DECLINED: 'bg-ground text-muted', EXPIRED: 'bg-ground text-muted', CANCELLED: 'bg-ground text-muted' }
const Pill = ({ s }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s] || 'bg-ground'}`}>{STATE[s] || s}</span>

function Bar({ lot }) {
  const t = lot.total_kg || 1
  const pct = (n) => `${Math.min(100, (n / t) * 100)}%`
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-ground" role="img" aria-label={`${kg(lot.confirmed_kg)} confirmed, ${kg(lot.pending_kg)} waiting, ${kg(lot.remaining_kg)} free`}>
        <span className="bg-river" style={{ width: pct(lot.confirmed_kg) }} />
        <span className="bg-gold" style={{ width: pct(lot.pending_kg) }} />
      </div>
      <p className="mt-1 text-xs text-muted">{`${kg(lot.confirmed_kg)} confirmed · ${kg(lot.pending_kg)} waiting · ${kg(lot.remaining_kg)} free`}</p>
    </div>
  )
}

export default function Lots() {
  const { user } = useAuth()
  const buyer = user.role === 'BUYER'
  const toast = useToast()
  const { data: lots, error, loading, reload } = useLoad(() => api.lots(), [])
  const { data: res, reload: reloadRes } = useLoad(() => api.reservations(), [])
  const { data: listings } = useLoad(() => (buyer ? Promise.resolve([]) : api.listings({ status: 'AVAILABLE' })), [buyer])
  const { data: crops } = useLoad(() => (buyer ? Promise.resolve([]) : api.crops()), [buyer])
  const { data: coops } = useLoad(() => (user.role === 'ADMIN' ? api.cooperatives() : Promise.resolve([])), [user.role])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const [amount, setAmount] = useState({})
  const [busy, setBusy] = useState(false)

  const refresh = () => { reload(); reloadRes() }
  const free = (listings || []).filter((l) => l.status === 'AVAILABLE' && !l.in_lot)
  const choices = form ? free.filter((l) => l.crop_code === form.crop_code && (user.role !== 'ADMIN' || !form.cooperative_id || l.cooperative_id === Number(form.cooperative_id))) : []

  async function make(ev) {
    ev.preventDefault()
    const e = {}
    if (user.role === 'ADMIN' && !form.cooperative_id) e.cooperative_id = 'Choose a cooperative.'
    if (!form.crop_code) e.crop_code = 'Choose a crop.'
    if (form.title.trim().length < 2) e.title = 'Give the lot a short name.'
    if (form.listing_ids.length < 2) e.listing_ids = 'Choose at least two listings.'
    setErrors(e); setFormError('')
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.createLot({ crop_code: form.crop_code, title: form.title.trim(), listing_ids: form.listing_ids, ...(form.cooperative_id ? { cooperative_id: Number(form.cooperative_id) } : {}) })
      toast('Lot created. Buyers can now reserve from it.'); setForm(null); refresh()
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setFormError(r.message) }
    setBusy(false)
  }
  const act = (fn, msg) => async () => { setPageError(''); try { await fn(); if (msg) toast(msg) } catch (e) { setPageError(e.message) } refresh() }
  async function reserve(lot) {
    setPageError('')
    const v = Number(amount[lot.lot_id])
    if (!(v > 0)) { setPageError('Enter how many kilograms you want.'); return }
    try { await api.reserve(lot.lot_id, v); toast('Request sent. The cooperative has 48 hours to answer.'); setAmount({ ...amount, [lot.lot_id]: '' }) } catch (e) { setPageError(e.message) }
    refresh()
  }

  const waiting = (res || []).filter((r) => r.status === 'PENDING')
  return (
    <>
      <PageHeader title={buyer ? 'Lots for sale' : 'Lots'} actions={!buyer && <button type="button" className="btn-primary" onClick={() => { setForm({ crop_code: '', cooperative_id: '', title: '', listing_ids: [] }); setErrors({}); setFormError('') }}>Create a lot</button>}>
        {buyer
          ? 'A lot is stock from one cooperative, grouped so you can order a bigger amount in one request. A request is held for 48 hours. No money moves here; this records the agreement only.'
          : 'Group several farmers’ listings of one crop into a single lot a buyer can reserve. A request lapses after 48 hours if nobody answers, so stock is never held by someone who went quiet.'}
      </PageHeader>
      <Notice>{pageError || error}</Notice>
      {!buyer && waiting.length > 0 && <p className="mb-4 rounded-lg bg-gold-soft px-4 py-3 text-sm font-semibold text-warn">{`${waiting.length} ${waiting.length === 1 ? 'request is' : 'requests are'} waiting for an answer.`}</p>}

      {form && (
        <Drawer title="Create a lot" subtitle="Two or more available listings of the same crop." onClose={() => setForm(null)}>
          <form onSubmit={make} noValidate className="grid gap-5" aria-label="Create a lot">
            {formError && <Notice>{formError}</Notice>}
            {user.role === 'ADMIN' && (
              <Field label="Cooperative" error={errors.cooperative_id}>
                {(p) => <select {...p} value={form.cooperative_id} onChange={(e) => setForm({ ...form, cooperative_id: e.target.value, listing_ids: [] })}><option value="">Choose…</option>{(coops || []).map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}
              </Field>
            )}
            <Field label="Crop" error={errors.crop_code}>
              {(p) => <select {...p} value={form.crop_code} onChange={(e) => setForm({ ...form, crop_code: e.target.value, listing_ids: [] })}><option value="">Choose…</option>{(crops || []).map((c) => <option key={c.crop_code} value={c.crop_code}>{c.crop_name}</option>)}</select>}
            </Field>
            <Field label="Lot name" value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} error={errors.title} hint="For example: Juba sorghum, November." />
            <fieldset>
              <legend className="mb-1 block text-sm font-semibold">Listings to include</legend>
              {!form.crop_code ? <p className="text-sm text-muted">Choose a crop first.</p> : choices.length === 0 ? <p className="text-sm text-muted">No available listings of this crop that are not already in a lot.</p> : (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {choices.map((l) => (
                    <li key={l.listing_id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                        <input type="checkbox" checked={form.listing_ids.includes(l.listing_id)} onChange={(e) => setForm({ ...form, listing_ids: e.target.checked ? [...form.listing_ids, l.listing_id] : form.listing_ids.filter((x) => x !== l.listing_id) })} />
                        <span className="flex-1">{l.farmer_name || 'Cooperative stock'}</span>
                        <span className="text-muted">{`${kg(l.volume_kg)} at ${ssp(l.asking_price_ssp_per_kg)}`}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {errors.listing_ids && <p className="mt-1 text-xs font-semibold text-critical">{errors.listing_ids}</p>}
            </fieldset>
            <div className="flex gap-3"><button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create lot'}</button><button type="button" className="btn-quiet" onClick={() => setForm(null)}>Cancel</button></div>
          </form>
        </Drawer>
      )}

      {loading && !lots ? <p className="text-muted">Loading…</p> : (lots || []).length === 0 ? (
        <div className="panel px-4 py-10 text-center text-sm text-muted">{buyer ? 'No lots are open right now. Check Buy for single listings.' : 'No lots yet. Create one from two or more listings of the same crop.'}</div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {lots.map((l) => (
            <li key={l.lot_id} className="panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-display text-lg font-bold">{l.title}</p><p className="text-sm text-muted">{l.crop_name} · {l.cooperative_name}, {l.county_name}</p></div>
                {l.status !== 'OPEN' && <span className="rounded-full bg-ground px-2.5 py-0.5 text-xs font-semibold text-muted">{l.status === 'CLOSED' ? 'Fully reserved' : 'Closed'}</span>}
              </div>
              <p className="mt-3 text-sm"><span className="figure-num text-xl">{kg(l.total_kg)}</span> <span className="text-muted">{`from ${l.listing_count} listings, average ${l.average_price_ssp_per_kg !== null ? ssp(l.average_price_ssp_per_kg) : '–'} per kg`}</span></p>
              <div className="mt-2"><Bar lot={l} /></div>
              {!buyer && l.items && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Listings in this lot</summary><ul className="mt-2 space-y-1 text-muted">{l.items.map((i) => <li key={i.listing_id}>{`${i.farmer_name || 'Cooperative stock'}: ${kg(i.volume_kg)} at ${ssp(i.asking_price_ssp_per_kg)}`}</li>)}</ul></details>}
              {buyer && l.status === 'OPEN' && (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="text-sm font-semibold">Kilograms to reserve
                    <input type="number" min="1" max={l.remaining_kg} step="any" className="mt-1 block w-40 rounded-lg border border-line bg-surface px-3 py-2" value={amount[l.lot_id] ?? ''} onChange={(e) => setAmount({ ...amount, [l.lot_id]: e.target.value })} />
                  </label>
                  <button type="button" className="btn-primary" disabled={l.remaining_kg <= 0} onClick={() => reserve(l)}>Request<span className="sr-only"> {l.title}</span></button>
                </div>
              )}
              {buyer && (l.my_reservations || []).length > 0 && (
                <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
                  {l.my_reservations.map((r) => (
                    <li key={r.reservation_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span>{kg(r.volume_kg)} <Pill s={r.status} />{r.status === 'PENDING' && <span className="text-muted">{` · lapses ${when(r.expires_at)}`}</span>}</span>
                      {(r.status === 'PENDING' || r.status === 'CONFIRMED') && <button type="button" className="btn-quiet px-3 py-1" onClick={act(() => api.cancelReservation(r.reservation_id), 'Request cancelled.')}>Cancel</button>}
                    </li>
                  ))}
                </ul>
              )}
              {!buyer && l.status === 'OPEN' && l.confirmed_kg === 0 && l.pending_kg === 0 && <button type="button" className="btn-quiet mt-3" onClick={act(() => api.deleteLot(l.lot_id), 'Lot removed. The listings are free again.')}>Remove lot<span className="sr-only"> {l.title}</span></button>}
            </li>
          ))}
        </ul>
      )}

      {!buyer && (res || []).length > 0 && (
        <>
          <h2 className="section-title mt-8">Reservation requests</h2>
          <ul className="panel mt-3 divide-y divide-line">
            {res.map((r) => (
              <li key={r.reservation_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div><p className="font-semibold">{`${r.buyer_name} wants ${kg(r.volume_kg)} of ${r.lot_title}`}</p><p className="text-sm text-muted">{`${r.buyer_email} · asked ${when(r.created_at)}${r.status === 'PENDING' ? ` · lapses ${when(r.expires_at)}` : ''}`}</p></div>
                {r.status === 'PENDING' ? (
                  <div className="flex gap-2"><button type="button" className="btn-primary px-3 py-1.5" onClick={act(() => api.decideReservation(r.reservation_id, 'CONFIRMED'), 'Request confirmed.')}>Confirm<span className="sr-only"> {r.buyer_name}</span></button><button type="button" className="btn-quiet px-3 py-1.5" onClick={act(() => api.decideReservation(r.reservation_id, 'DECLINED'), 'Request declined.')}>Decline<span className="sr-only"> {r.buyer_name}</span></button></div>
                ) : <Pill s={r.status} />}
              </li>
            ))}
          </ul>
        </>
      )}
      {buyer && (res || []).length > 0 && <p className="mt-6 text-sm text-muted">Your requests are listed under each lot. A request the cooperative does not answer within 48 hours lapses on its own.</p>}
    </>
  )
}
