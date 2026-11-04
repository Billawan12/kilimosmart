import { ssp } from '../utils'
import { locale } from '../i18n'

const day = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })

/** Average asking price over time for one crop. Needs listings on at least three different days to say anything. */
export default function PriceTrend({ points, color = '#0E7490' }) {
  if (!points || points.length < 3) {
    return <p className="text-sm text-muted">Not enough listings over time yet to show a price trend.</p>
  }
  const first = points[0], last = points[points.length - 1]
  const vals = points.map((p) => p.average_price_ssp_per_kg)
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const W = 220, H = 48
  const t = (d) => new Date(d).getTime()
  const x = (p) => ((t(p.day) - t(first.day)) / Math.max(1, t(last.day) - t(first.day))) * W
  const y = (v) => H - 4 - ((v - lo) / Math.max(1, hi - lo)) * (H - 8)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)} ${y(p.average_price_ssp_per_kg).toFixed(1)}`).join(' ')
  const change = Math.round((last.average_price_ssp_per_kg / first.average_price_ssp_per_kg - 1) * 100)
  const word = change === 0 ? 'Unchanged' : change > 0 ? `Up ${change}%` : `Down ${Math.abs(change)}%`
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-12 w-full" role="img"
        aria-label={`Average asking price per kilogram, from ${ssp(first.average_price_ssp_per_kg)} on ${day(first.day)} to ${ssp(last.average_price_ssp_per_kg)} on ${day(last.day)}. ${word}.`}>
        <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={color} opacity=".1" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="mt-1 text-sm text-muted"><span className="font-semibold text-ink">{word}</span> since {day(first.day)} · {ssp(first.average_price_ssp_per_kg)} to {ssp(last.average_price_ssp_per_kg)} per kg</p>
    </div>
  )
}
