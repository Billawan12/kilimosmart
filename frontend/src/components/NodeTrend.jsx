import { api } from '../api/client'
import { useLoad } from '../hooks/useLoad'

/** A small trend line of the node's recent soil moisture, with the alert limit as a dashed line, and the trend in words. */
export default function NodeTrend({ nodeId, limit, stamp }) {
  const { data } = useLoad(() => api.nodeReadings(nodeId, { limit: 24 }), [nodeId, stamp])
  if (!data || data.length < 4) return null
  const pts = [...data].reverse().map((r) => ({ t: new Date(r.recorded_at).getTime(), v: r.soil_moisture_percentage }))
  const first = pts[0], last = pts[pts.length - 1]
  const hours = Math.max(1, Math.round((last.t - first.t) / 3600000))
  const delta = Math.round((last.v - first.v) * 10) / 10
  const word = Math.abs(delta) < 1.5 ? 'Steady' : delta > 0 ? 'Rising' : 'Falling'
  const detail = word === 'Steady' ? `about the same as ${hours} hours ago` : `${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)} points in ${hours} hours`

  const W = 200, H = 38
  const vals = pts.map((p) => p.v).concat(limit == null ? [] : [limit])
  const lo = Math.min(...vals) - 2, hi = Math.max(...vals) + 2
  const x = (t) => ((t - first.t) / Math.max(1, last.t - first.t)) * W
  const y = (v) => H - 3 - ((v - lo) / (hi - lo)) * (H - 6)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
  const colour = limit != null && last.v < limit ? '#A63D2F' : '#0E7490'
  return (
    <div className="mt-3 border-t border-line pt-3">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-9 w-full" role="img" aria-label={`Soil moisture trend: ${word.toLowerCase()}, ${detail}.`}>
        {limit != null && <line x1="0" x2={W} y1={y(limit)} y2={y(limit)} stroke="#6B7C78" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={colour} opacity=".12" />
        <path d={line} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="mt-1 text-xs text-muted"><span className="font-semibold text-ink">{word}</span>, {detail}</p>
    </div>
  )
}
