import { useState } from 'react'
import { api } from '../api/client'
import { apiErrors } from '../utils'
import Drawer from './Drawer'
import Field from './Field'
import Notice from './Notice'
import { useToast } from './Toast'

const EXAMPLE = 'full_name,phone_number,preferred_language\nAcuil Deng,+211911000001,en\nNyibol Majok,+211911000002,ar'

/** Paste a list or choose a .csv file. "Check" shows what would happen; "Import" saves the good rows. */
export default function ImportFarmers({ admin, coops, onClose, onDone }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [coop, setCoop] = useState('')
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState(false)

  async function pick(ev) {
    const file = ev.target.files?.[0]
    if (!file) return
    if (file.size > 60000) return setError('That file is too large. Import at most 200 farmers at a time.')
    setText(await file.text()); setReport(null); setError('')
  }

  async function run(dry_run) {
    setError('')
    if (!text.trim()) return setError('Paste your list or choose a file first.')
    if (admin && !coop) return setError('Choose a cooperative.')
    setBusy(true)
    try {
      const r = await api.importFarmers({ csv_text: text, dry_run, consent_confirmed: consent, ...(admin ? { cooperative_id: Number(coop) } : {}) })
      setReport(r)
      if (!dry_run) { toast(`${r.added} ${r.added === 1 ? 'farmer' : 'farmers'} added${r.skipped ? `, ${r.skipped} skipped` : ''}.`); onDone() }
    } catch (err) { setError(apiErrors(err).fields.csv_text || err.message); setReport(null) }
    setBusy(false)
  }

  return (
    <Drawer title="Import farmers from CSV" subtitle="Add up to 200 farmers at once. Rows with a problem are skipped and listed." onClose={onClose} wide>
      <div className="grid gap-5">
        <Notice>{error}</Notice>
        <p className="text-sm text-muted">The first line must name the columns. <code>preferred_language</code> is optional: <code>en</code> or <code>ar</code>. Phone numbers are +211 followed by 9 digits.</p>
        <pre className="overflow-x-auto rounded-lg bg-ground px-4 py-3 text-xs">{EXAMPLE}</pre>
        {admin && (
          <Field label="Cooperative">
            {(p) => <select {...p} value={coop} onChange={(e) => setCoop(e.target.value)}><option value="">Choose…</option>{coops.map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}</select>}
          </Field>
        )}
        <Field label="Choose a .csv file" type="file" accept=".csv,text/csv,text/plain" onChange={pick} />
        <Field label="Or paste the list here" hint="Spreadsheet tip: Save as CSV, open it in a text editor, and paste.">
          {(p) => <textarea {...p} rows={8} value={text} onChange={(e) => { setText(e.target.value); setReport(null) }} spellCheck="false" className={`${p.className} font-mono`} />}
        </Field>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span><span className="font-semibold">These farmers agreed to receive messages</span><br /><span className="text-muted">Tick this only if every farmer on the list told you so. Otherwise they are saved as “consent not recorded”.</span></span></label>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => run(true)}>Check the list</button>
          <button type="button" className="btn-primary" disabled={busy || (report?.dry_run && report.added === 0)} onClick={() => run(false)}>{busy ? 'Working…' : 'Import'}</button>
          <button type="button" className="btn-quiet" onClick={onClose}>Close</button>
        </div>
        {report && (
          <section aria-live="polite" aria-label="Import result" className="panel p-4 text-sm">
            <p className="font-semibold">{report.dry_run ? `${report.added} ready to import, ${report.skipped} with a problem.` : `${report.added} added, ${report.skipped} skipped.`}</p>
            {report.errors.length > 0 && (
              <ul className="mt-3 space-y-1">
                {report.errors.map((e, i) => <li key={i}><span className="font-semibold">Line {e.line}:</span> {e.message}</li>)}
              </ul>
            )}
          </section>
        )}
      </div>
    </Drawer>
  )
}
