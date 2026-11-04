import { useState } from 'react'
import { api, downloadAlertsCsv } from '../api/client'
import DataTable from '../components/DataTable'
import Icon from '../components/Icon'
import Notice from '../components/Notice'
import PageHeader from '../components/PageHeader'
import StatStrip from '../components/StatStrip'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useLoad } from '../hooks/useLoad'
import { kg, nice, plural, ssp, when } from '../utils'

const PERIODS = [7, 30, 90]
const words = (s) => String(s || '').replaceAll('_', ' ').toLowerCase()
const ACCENT = { warning: 'border-gold bg-gold-soft', info: 'border-river bg-river-soft' }

function Section({ id, title, intro, children }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="section-title">{title}</h2>
      {intro && <p className="mb-4 mt-1 text-sm text-muted">{intro}</p>}
      {!intro && <div className="mb-4" />}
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
          <div className="no-print flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" onClick={() => window.print()}>
              <Icon name="print" className="h-4 w-4" />Print
            </button>
            <button type="button" className="btn-quiet" onClick={exportCsv} disabled={exporting}>
              <Icon name="download" className="h-4 w-4" />{exporting ? 'Preparing file…' : 'Download alerts (CSV)'}
            </button>
          </div>
        }
      >
        {user.role === 'ADMIN' ? 'All cooperatives.' : 'Your cooperative.'} Alerts, messages, field nodes and harvest listings for the period you choose.
      </PageHeader>

      <div role="group" aria-label="Time period" className="mb-2 inline-flex rounded-full border border-line bg-surface p-1">
        {PERIODS.map((p) => (
          <button key={p} type="button" aria-pressed={days === p} onClick={() => setDays(p)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${days === p ? 'bg-night text-white' : 'hover:bg-river-soft'}`}>
            Last {p} days
          </button>
        ))}
      </div>

      <Notice>{error}</Notice>
      <Notice>{exportError}</Notice>
      {loading && !data && <p className="mt-6 text-muted">Loading…</p>}

      {data && (
        <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <p className="mb-6 mt-3 text-sm text-muted">Covers the last {data.period_days} days, up to {when(data.generated_at)}.</p>

          <StatStrip
            items={[
              { label: 'Alerts', value: t.alerts, note: `${t.critical_alerts} critical` },
              { label: 'SMS sent', value: t.sms_delivery_rate === null ? 'None yet' : `${t.sms_delivery_rate}%`, note: `${plural(t.sms, 'message', 'messages')}, ${t.sms_failed} failed` },
              { label: 'Nodes reporting', value: `${t.nodes_active - t.nodes_silent} of ${t.nodes_active}`, note: `${t.nodes_silent} silent for over a day` },
              { label: 'Harvest listed', value: kg(harvestTotal), note: 'Withdrawn listings left out' },
            ]}
          />

          <Section id="attention" title="Needs attention">
            {data.attention.length === 0 ? (
              <p className="panel px-5 py-4 text-sm">Nothing needs attention. Nodes are reporting and messages are going out.</p>
            ) : (
              <ul className="space-y-3">
                {data.attention.map((a, i) => (
                  <li key={i} className={`flex items-start gap-3 rounded-xl border-l-4 px-5 py-3.5 text-[15px] ${ACCENT[a.level] || ACCENT.info}`}>
                    <StatusBadge value={a.level === 'warning' ? 'WARNING' : 'INFO'} />
                    <span>{a.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="alerts" title="Alerts by county and crop" intro="How often each rule fired in this period.">
            <DataTable
              caption="Alerts by county, crop, rule and severity"
              rows={data.alerts}
              rowKey={(r) => `${r.county_name}${r.crop_code}${r.metric}${r.severity}`}
              empty="No alerts in this period."
              columns={[
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop', render: (r) => nice(r.crop_code) },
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
                { key: 'farmer_name', label: 'Farmer', render: (r) => <span className="font-semibold">{r.farmer_name}</span> },
                { key: 'county_name', label: 'County' },
                { key: 'crops', label: 'Crop', render: (r) => String(r.crops || '').split(',').map(nice).join(', ') },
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
                { key: 'device_uid', label: 'Node', render: (r) => <span className="font-mono text-xs font-semibold">{r.device_uid}</span> },
                { key: 'farmer_name', label: 'Farmer' },
                { key: 'county_name', label: 'County' },
                { key: 'crop_code', label: 'Crop', render: (r) => nice(r.crop_code) },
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
                { key: 'crop_code', label: 'Crop', render: (r) => nice(r.crop_code) },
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
                { key: 'crop_code', label: 'Crop', render: (r) => nice(r.crop_code) },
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
