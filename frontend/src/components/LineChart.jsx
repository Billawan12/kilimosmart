import { locale } from '../i18n'

const W = 640, H = 250, L = 56, R = 18, T = 16, B = 40
const short = (t) => new Date(t).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** A small, dependency-free line chart. Alert limits are drawn as dashed lines so the reason for an alert is visible. */
export default function LineChart({ title, unit = '', points, limits = [], yMin, yMax }) {
  if (!points.length) return null
  const ts = points.map((p) => new Date(p.t).getTime())
  const vs = points.map((p) => p.v)
  const all = [...vs, ...limits.map((l) => l.value)]
  let lo = Math.min(...all), hi = Math.max(...all)
  const pad = (hi - lo || 1) * 0.1
  lo = yMin ?? Math.floor(lo - pad)
  hi = yMax ?? Math.ceil(hi + pad)
  const t0 = Math.min(...ts), t1 = Math.max(...ts)
  const x = (t) => L + (t1 === t0 ? (W - L - R) / 2 : ((t - t0) / (t1 - t0)) * (W - L - R))
  const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B)
  // round tick values (0, 25, 50, 75, 100) instead of thirds
  const step = [1, 2, 2.5, 5, 10, 20, 25, 50, 100].find((n) => n >= (hi - lo) / 4) || 100
  const ticks = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(new Date(p.t).getTime()).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
  const last = vs[vs.length - 1]
  const label = `${title}: latest ${last}${unit}, lowest ${Math.min(...vs)}${unit}, highest ${Math.max(...vs)}${unit}, over ${points.length} readings.${limits.map((l) => ` ${l.label} ${l.value}${unit}.`).join('')}`

  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-sm font-semibold">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full rounded-md border border-line bg-surface">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-[rgb(var(--c-chart-grid))]" strokeWidth="1" />
            <text x={L - 8} y={y(v) + 6} textAnchor="end" fontSize="17" className="fill-muted">{v}</text>
          </g>
        ))}
        {limits.map((l) => (
          <g key={l.label}>
            <line x1={L} x2={W - R} y1={y(l.value)} y2={y(l.value)} className="stroke-critical" strokeWidth="2" strokeDasharray="7 5" />
            <text x={W - R - 4} y={y(l.value) + (vs.slice(-12).reduce((a, b) => a + b, 0) / Math.min(12, vs.length) > l.value ? 22 : -8)} textAnchor="end" fontSize="17" fontWeight="700" className="fill-critical">{l.label} {l.value}{unit}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#0E7490" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.length <= 60 && points.map((p) => <circle key={p.t} cx={x(new Date(p.t).getTime())} cy={y(p.v)} r="3" fill="#0E7490" />)}
        {[t0, (t0 + t1) / 2, t1].map((t, i) => (
          <text key={i} x={x(t)} y={H - 12} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} fontSize="16" className="fill-muted">{short(t)}</text>
        ))}
      </svg>
    </figure>
  )
}
