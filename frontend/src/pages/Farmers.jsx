import { useState } from 'react'
import DataTable from '../components/DataTable'
import Field from '../components/Field'
import PageHeader from '../components/PageHeader'
import SampleNotice from '../components/SampleNotice'
import { useAuth } from '../context/AuthContext'
import { farmers as initial } from '../sampleData'

const PHONE_PATTERN = /^\+211\d{9}$/

export default function Farmers() {
  const { user } = useAuth()
  const [rows, setRows] = useState(initial)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState({})
  const [saved, setSaved] = useState('')

  function validate() {
    const next = {}
    const n = name.trim()
    if (!n) next.name = 'Enter the farmer’s full name.'
    else if (n.length < 2 || n.length > 100) next.name = 'Use between 2 and 100 characters.'
    if (!phone.trim()) next.phone = 'Enter a phone number.'
    else if (!PHONE_PATTERN.test(phone.trim())) next.phone = 'Use +211 followed by 9 digits, with no spaces.'
    else if (rows.some((r) => r.phone === phone.trim())) next.phone = 'A farmer with this phone number is already registered.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function onSubmit(e) {
    e.preventDefault()
    setSaved('')
    if (!validate()) return
    setRows([...rows, { id: Date.now(), name: name.trim(), phone: phone.trim(), county: user.county_name || 'Juba', node: null }])
    setSaved(`${name.trim()} added to this preview.`)
    setName(''); setPhone(''); setErrors({})
  }

  return (
    <>
      <PageHeader title="Farmers" actions={<button type="button" className="btn-primary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close form' : 'Register farmer'}</button>}>
        Farmers receive alerts by SMS only. They do not sign in.
      </PageHeader>
      <SampleNotice />

      {open && (
        <form onSubmit={onSubmit} noValidate className="panel mb-6 grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Full name" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
          <Field label="Phone number" name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} hint="Example: +211900000123" inputMode="tel" autoComplete="off" />
          <div className="flex items-center gap-4 sm:col-span-2">
            <button type="submit" className="btn-primary">Save farmer</button>
            {saved && <p role="status" className="text-sm font-semibold text-ok">{saved}</p>}
          </div>
        </form>
      )}

      <DataTable
        caption="Registered farmers"
        rows={rows}
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'phone', label: 'Phone' },
          { key: 'county', label: 'County' },
          { key: 'node', label: 'Field node', render: (r) => r.node || <span className="text-muted">No node yet</span> },
        ]}
      />
    </>
  )
}
