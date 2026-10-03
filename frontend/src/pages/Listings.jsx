import { useState } from 'react'
import DataTable from '../components/DataTable'
import Field from '../components/Field'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { formatKg, listings as initial } from '../sampleData'

export default function Listings() {
  const { user } = useAuth()
  // An operator sees only their own cooperative's listings.
  const [rows, setRows] = useState(initial)
  const mine = rows.filter((l) => !user.county_name || l.county === user.county_name)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ crop: '', volume: '', price: '' })
  const [errors, setErrors] = useState({})
  const [saved, setSaved] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  function validate() {
    const next = {}
    if (!form.crop) next.crop = 'Choose a crop.'
    const volume = Number(form.volume)
    if (form.volume === '') next.volume = 'Enter the volume in kilograms.'
    else if (!(volume > 0)) next.volume = 'Volume must be more than 0 kg.'
    else if (volume > 1000000) next.volume = 'Volume cannot be more than 1,000,000 kg.'
    const price = Number(form.price)
    if (form.price === '') next.price = 'Enter the asking price per kilogram.'
    else if (!(price >= 0)) next.price = 'Price cannot be negative.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function onSubmit(e) {
    e.preventDefault()
    setSaved('')
    if (!validate()) return
    setRows([...rows, {
      id: Date.now(), cooperative: user.cooperative_name || 'Your cooperative', county: user.county_name || 'Juba',
      crop: form.crop, volumeKg: Number(form.volume), price: Number(form.price), status: 'AVAILABLE',
    }])
    setSaved('Listing added to this preview.')
    setForm({ crop: '', volume: '', price: '' }); setErrors({})
  }

  return (
    <>
      <PageHeader title="Listings" actions={<button type="button" className="btn-primary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close form' : 'Create listing'}</button>}>
        Post your cooperative’s pooled harvest. Buyers see volume by county and crop, never farmers’ phone numbers.
      </PageHeader>
      <SampleNotice />

      {open && (
        <form onSubmit={onSubmit} noValidate className="panel mb-6 grid gap-4 p-5 sm:grid-cols-3">
          <Field label="Crop" error={errors.crop}>
            {(props) => (
              <select {...props} value={form.crop} onChange={set('crop')}>
                <option value="">Choose a crop</option>
                <option>Sorghum</option>
                <option>Groundnut</option>
              </select>
            )}
          </Field>
          <Field label="Volume (kg)" type="number" min="0" step="any" inputMode="decimal" value={form.volume} onChange={set('volume')} error={errors.volume} />
          <Field label="Asking price (SSP per kg)" type="number" min="0" step="any" inputMode="decimal" value={form.price} onChange={set('price')} error={errors.price} />
          <div className="flex items-center gap-4 sm:col-span-3">
            <button type="submit" className="btn-primary">Save listing</button>
            {saved && <p role="status" className="text-sm font-semibold text-ok">{saved}</p>}
          </div>
        </form>
      )}

      <DataTable
        caption="Your cooperative’s listings"
        rows={mine}
        columns={[
          { key: 'crop', label: 'Crop' },
          { key: 'volumeKg', label: 'Volume (kg)', align: 'right', render: (r) => formatKg(r.volumeKg) },
          { key: 'price', label: 'Price (SSP per kg)', align: 'right', render: (r) => formatKg(r.price) },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]}
      />
    </>
  )
}
