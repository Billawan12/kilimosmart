import { useEffect, useState } from 'react'

// Soil moisture drawn as a tube of water, with a notch where this crop's alert limit sits.
// The scale runs from 0 to 60 percent. Only the notch and the number matter; the words next to the
// gauge say the same thing, so the colour is never the only signal.
const MAX = 60
const H = 132
const W = 34

export function moistureState(value, limit) {
  if (value == null) return { key: 'none', word: 'No reading yet', fill: '#B8C4C1' }
  if (limit == null) return { key: 'ok', word: 'Reading received', fill: '#0E7490' }
  if (value < limit) return { key: 'low', word: `Below the ${limit}% alert limit`, fill: '#A63D2F' }
  if (value < limit * 1.25) return { key: 'near', word: `Close to the ${limit}% alert limit`, fill: '#B7791F' }
  return { key: 'ok', word: `Above the ${limit}% alert limit`, fill: '#0E7490' }
}

export default function MoistureGauge({ value, limit, delay = 0 }) {
  const st = moistureState(value, limit)
  const level = value == null ? 0 : Math.min(1, value / MAX) * (H - 8)
  // The water rises to its level once on arrival, then moves smoothly whenever a new reading changes it.
  const [up, setUp] = useState(false)
  useEffect(() => { const t = setTimeout(() => setUp(true), 40); return () => clearTimeout(t) }, [])
  const limitY = limit == null ? null : H - 4 - Math.min(1, limit / MAX) * (H - 8)
  const id = `tube-${Math.round((value ?? 0) * 10)}-${limit ?? 'x'}-${delay}`
  return (
    <svg viewBox={`0 0 ${W + 16} ${H}`} width={W + 16} height={H} role="img" aria-label={`Soil moisture ${value ?? 'unknown'} percent. ${st.word}.`} className="shrink-0">
      <defs><clipPath id={id}><rect x="8" y="2" width={W} height={H - 4} rx="15" /></clipPath></defs>
      <rect x="8" y="2" width={W} height={H - 4} rx="15" className="fill-[rgb(var(--c-gauge-track))] stroke-line" strokeWidth="1.5" />
      <g clipPath={`url(#${id})`}>
        {value != null && (
          <g style={{ transform: `translateY(${up ? H - 2 - level : H + 8}px)`, transition: `transform 1.3s cubic-bezier(.2,.7,.2,1) ${up ? delay : 0}ms, fill 0.6s` }}>
            <path d={`M8 0 q8.5 -5 17 0 t17 0 V ${H + 12} H8 Z`} fill={st.fill} style={{ transition: 'fill .6s' }} />
            <rect x="8" y="0" width="9" height={H + 12} fill="#fff" opacity=".16" />
          </g>
        )}
      </g>
      {limitY != null && (
        <g>
          <line x1="2" x2={W + 14} y1={limitY} y2={limitY} className="stroke-ink" strokeWidth="2" strokeDasharray="4 3" />
          <path d={`M0 ${limitY - 4} L6 ${limitY} L0 ${limitY + 4} Z`} className="fill-ink" />
        </g>
      )}
    </svg>
  )
}
