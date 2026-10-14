import { useState } from 'react'
import { api, downloadAlertsCsv } from '../api/client'
import DataTable from '../components/DataTable'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { useLoad } from '../hooks/useLoad'
import { useAuth } from '../context/AuthContext'
import { kg, ssp, when } from '../utils'

const PERIODS = [7, 30, 90]
const words = (s) => String(s || '').replaceAll('_', ' ').toLowerCase()

function Figure({ label, value, note }) {
  return (
    <div className="panel p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-bold">{value}</dd>
      {note && <dd className="mt-1 text-sm text-muted">{note}</dd>}
    </div>
  )
}

function Section({ id, title, intro, children }) {
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="font-display text-lg font-bold">{title}</h2>
      {intro && <p className="mb-3 mt-1 text-sm text-muted">{intro}</p>}
      {children}
    </section>
  )
}

export default function Reports() {
  const { user } = useAuth()
  const [days, setDays] = useState(30)
  const [exportError, setExportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const { data, error, loading } = useLoad(() => api.reportSummary({ days }), [days])

  async function exportCsv() {
    setExportError('')
    setExporting(true)
    try {
      await downloadAlertsCsv({ days })
    } catch (err) {
      setExportError(err.message)
    } finally {
      setExporting(false)
    }
  }

  const t = data?.totals
  const harvestTotal = (data?.harvest || []).reduce((n, h) => n + h.volume_kg, 0)

  return (
    <>
      <PageHeader
        title="Reports"
        actions={
          <button type="button" className="btn btn-quiet" onClick={exportCsv} disabled={exporting}>
            {exporting ? 'Preparing file…' : 'Download alerts (CSV)'}
          </button>
        }
      >
        {user.role === 'ADMIN' ? 'All cooperatives.' : 'Your cooperative.'} Alerts, messages, field nodes and harvest listings in one place.
      </PageHeader>

      <div role="group" aria-label="Time period" className="mb-4 flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <button key={p} type="button" aria-pressed={days === p} onClick={() => setDays(p)} className={`btn ${days === p ? 'btn-primary' : 'btn-quiet'}`}>
            Last {p} days
          </button>
        ))}
      </div>

      <Notice>{error}</Notice>
      <Notice>{exportError}</Notice>
      {loading && !data && <p className="text-muted">Loading…</p>}

      {data && (
        <div aria-busy={loading}>
          <p className="text-sm text-muted">Covers the last {data.period_days} days, up to {when(data.generated_at)}.</p>

          <Section id="attention" title="Needs attention">
            {data.attention.length === 0 ? (
              <p className="panel px-4 py-3 text-sm">Nothing needs attention. Nodes are reporting and messages are going out.</p>
            ) : (
              <ul className="space-y-2">
                {data.attention.map((a, i) => (
                  <li key={i} className="panel flex items-start gap-3 px-4 py-3 text-sm">
                    <StatusBadge value={a.level === 'warning' ? 'WARNING' : 'INFO'} />
                    <span>{a.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="figures" title="Key figures">
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Figure label="Alerts" value={t.alerts} note={`${t.critical_alerts} critical`} />
              <Figure label="SMS sent" value={t.sms_delivery_rate === null ? 'None yet' : `${t.sms_delivery_rate}%`} note={`${t.sms} messages, ${t.sms_failed} failed`} />
              <Figure label="Nodes reporting" value={`${t.nodes_active - t.nodes_silent} of ${t.nodes_active}`} note={`${t.nodes_silent} silent for over a day`} />
              <Figure label="Harvest listed" value={kg(harvestTotal)} note="Withdrawn listings left out" />
            </dl>
          </Section>

          <Section id="alerts" title="Alerts by county and crop" intro="How often each rule fired in this period.">
            <DataTable
              caption="Alerts by county, crop, rule and severity"
              rows={data.alerts}
              rowKey={(r) => `${r.county_name}${r.crop_code}${r.metric}${r.severity}`}
              empty="No alerts in this period."
              columns={[
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop' },
                { key: 'metric', label: 'Reading', render: (r) => words(r.metric) },
                { key: 'severity', label: 'Severity', render: (r) => <StatusBadge value={r.severity} /> },
                { key: 'alerts', label: 'Alerts', align: 'right' },
              ]}
            />
          </Section>

          <Section id="repeat" title="Farmers with the most alerts" intro="Up to five. These farmers may need a visit or a call.">
            <DataTable
              caption="Farmers with the most alerts"
              rows={data.repeat_alerts}
              rowKey={(r) => r.farmer_id}
              empty="No alerts in this period."
              columns={[
                { key: 'farmer_name', label: 'Farmer' },
                { key: 'county_name', label: 'County' },
                { key: 'crops', label: 'Crop', render: (r) => String(r.crops || '').replaceAll(',', ', ') },
                { key: 'alerts', label: 'Alerts', align: 'right' },
                { key: 'last_alert_at', label: 'Latest', render: (r) => when(r.last_alert_at) },
              ]}
            />
          </Section>

          <Section id="nodes" title="Field nodes" intro="A node is silent if it is active but has sent nothing for over 24 hours.">
            <DataTable
              caption="Field nodes and when each last sent a reading"
              rows={data.nodes}
              rowKey={(r) => r.node_id}
              empty="No field nodes are registered."
              columns={[
                { key: 'device_uid', label: 'Node' },
                { key: 'farmer_name', label: 'Farmer' },
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop' },
                { key: 'last_reading_at', label: 'Last reading', render: (r) => (r.last_reading_at ? when(r.last_reading_at) : 'Never') },
                { key: 'silent', label: 'State', render: (r) => (r.silent ? <StatusBadge value="WARNING" /> : <StatusBadge value={r.status} />) },
              ]}
            />
          </Section>

          <Section id="readings" title="Readings received" intro="What the nodes measured in this period.">
            <DataTable
              caption="Readings by county and crop"
              rows={data.readings}
              rowKey={(r) => `${r.county_name}${r.crop_code}`}
              empty="No readings in this period."
              columns={[
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop' },
                { key: 'readings', label: 'Readings', align: 'right' },
                { key: 'avg_moisture', label: 'Average soil moisture', align: 'right', render: (r) => `${r.avg_moisture}%` },
                { key: 'min_moisture', label: 'Lowest soil moisture', align: 'right', render: (r) => `${r.min_moisture}%` },
                { key: 'max_temperature', label: 'Highest temperature', align: 'right', render: (r) => `${r.max_temperature} °C` },
              ]}
            />
          </Section>

          <Section id="harvest" title="Harvest listed for sale" intro="Total volume by county, crop and listing status. The price is weighted by volume.">
            <DataTable
              caption="Harvest listings by county, crop and status"
              rows={data.harvest}
              rowKey={(r) => `${r.county_name}${r.crop_code}${r.status}`}
              empty="No harvest has been listed."
              columns={[
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.status} /> },
                { key: 'listings', label: 'Listings', align: 'right' },
                { key: 'volume_kg', label: 'Volume', align: 'right', render: (r) => kg(r.volume_kg) },
                { key: 'average_price_ssp_per_kg', label: 'Average price per kg', align: 'right', render: (r) => ssp(r.average_price_ssp_per_kg) },
              ]}
            />
          </Section>

          {data.rejections && (
            <Section id="refused" title="Readings the system refused" intro="Why incoming readings were turned away. Administrators only.">
              <DataTable
                caption="Refused readings by reason"
                rows={data.rejections}
                rowKey={(r) => r.category}
                empty="No readings were refused in this period."
                columns={[
                  { key: 'category', label: 'Reason' },
                  { key: 'refused', label: 'Readings', align: 'right' },
                ]}
              />
            </Section>
          )}
        </div>
      )}
    </>
  )
}
