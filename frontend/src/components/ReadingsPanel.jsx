import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'
import { when } from '../utils'
import LineChart from './LineChart'
import Notice from './Notice'

/** Moisture and temperature history for one node, with the crop's alert limits drawn in. */
export default function ReadingsPanel({ node, onClose, embedded = false }) {
  const { data: readings, error, loading } = useLoad(() => api.nodeReadings(node.node_id, { limit: 200 }), [node.node_id])
  const { data: rules } = useLoad(() => api.rules(), [])
  const chrono = [...(readings || [])].reverse()
  const limit = (metric, op) => (rules || []).filter((r) => r.crop_code === node.crop_code && r.metric === metric && r.operator === op && r.is_active)
    .map((r) => ({ value: r.threshold, label: r.severity.charAt(0) + r.severity.slice(1).toLowerCase() + ' limit' }))

  return (
    <section className={embedded ? '' : 'panel mb-6 p-5'} aria-labelledby={embedded ? undefined : `readings-${node.node_id}`}>
      {!embedded && (
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h2 id={`readings-${node.node_id}`} className="text-lg font-semibold">Readings for {node.device_uid}</h2>
            <p className="text-sm text-muted">{node.farmer_name} · {node.crop_name} · {node.county_name}. These readings are simulated.</p>
          </div>
          <button type="button" className="btn-quiet" onClick={onClose}>Close</button>
        </div>
      )}
      <Notice>{error}</Notice>
      {loading && !readings ? <p className="text-muted">Loading…</p> : chrono.length === 0 ? (
        <p className="text-muted">This node has not sent any readings yet.</p>
      ) : (
        <>
          <div className={embedded ? 'grid gap-5' : 'grid gap-4 lg:grid-cols-2'}>
            <LineChart title="Soil moisture (%)" unit="%" yMin={0} yMax={Math.max(60, Math.ceil(Math.max(...chrono.map((r) => r.soil_moisture_percentage)) / 10) * 10 + 10)} points={chrono.map((r) => ({ t: r.recorded_at, v: r.soil_moisture_percentage }))} limits={limit('SOIL_MOISTURE', 'LT')} />
            <LineChart title="Temperature (°C)" unit=" °C" points={chrono.map((r) => ({ t: r.recorded_at, v: r.ambient_temperature_c }))} limits={limit('TEMPERATURE', 'GT')} />
          </div>
          <table className="mt-4 w-full text-left text-sm">
            <caption className="mb-1 text-left text-sm font-semibold">Latest readings</caption>
            <thead className="border-b border-line"><tr>{['Recorded', 'Moisture', 'Temperature', 'Index'].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {readings.slice(0, 8).map((r) => (
                <tr key={r.reading_id}><td className="py-2 pr-4">{when(r.recorded_at)}</td><td className="py-2 pr-4">{r.soil_moisture_percentage}%</td><td className="py-2 pr-4">{r.ambient_temperature_c} °C</td><td className="py-2 pr-4">{r.agronomic_index}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
