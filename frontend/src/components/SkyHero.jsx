// The top of the Overview: the sky over the Nile at the hour the page is opened, the same scene the landing page draws.
// Dawn, day, dusk and night each have their own palette. Adding ?sky=night to the address previews one.
export function skyFor(date = new Date(), force) {
  if (['dawn', 'day', 'dusk', 'night'].includes(force)) return force
  const h = date.getHours() + date.getMinutes() / 60
  return h >= 5 && h < 8 ? 'dawn' : h < 16.5 && h >= 8 ? 'day' : h >= 16.5 && h < 19 ? 'dusk' : 'night'
}

const SKY = {
  dawn: { grain: '#A8431F', top: '#BFD9E6', mid: '#F6D9BC', low: '#F2A66B', hills: ['#8FA59A', '#5F7F6E'], river: '#6FA8BC', text: 'dark', sun: '#F08A2C', glow: '#FFD9A0' },
  day: { grain: '#B5481F', top: '#9CCDE3', mid: '#CBE7F1', low: '#EAF4F4', hills: ['#9DB8A6', '#6B8F76'], river: '#4F9DB8', text: 'dark', sun: '#F4B63F', glow: '#FFF1BF' },
  dusk: { grain: '#C8643A', top: '#2D2A5E', mid: '#7A4B7C', low: '#E8884F', hills: ['#4A3F6B', '#2B2A4D'], river: '#6A5B8F', text: 'light', sun: '#F7A049', glow: '#FFC585' },
  night: { grain: '#6B4A66', top: '#14153A', mid: '#1F2250', low: '#32336B', hills: ['#252858', '#171A40'], river: '#2E3B72', text: 'light', sun: '#E8E6D2', glow: '#6C70B8' },
}

function Stalk({ x, h, lean = 0, stem, grain }) {
  const top = 222 - h
  const hx = x + lean
  // A sorghum head is a dense panicle of grains on top of a tall stem, with long arching leaves.
  const rows = [[0, 3], [8, 4], [16, 5], [24, 5], [32, 4], [40, 3]]
  return (
    <g>
      <path d={`M${x} 224 Q ${x + lean * 0.3} ${222 - h * 0.5} ${hx} ${top + 36}`} stroke={stem} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d={`M${x + lean * 0.2} ${222 - h * 0.3} C ${x - 24} ${222 - h * 0.42} ${x - 40} ${222 - h * 0.34} ${x - 52} ${222 - h * 0.1} C ${x - 34} ${222 - h * 0.3} ${x - 18} ${222 - h * 0.26} ${x + lean * 0.2} ${222 - h * 0.26} Z`} fill={stem} />
      <path d={`M${x + lean * 0.4} ${222 - h * 0.5} C ${x + 26} ${222 - h * 0.62} ${x + 44} ${222 - h * 0.52} ${x + 56} ${222 - h * 0.3} C ${x + 38} ${222 - h * 0.48} ${x + 20} ${222 - h * 0.46} ${x + lean * 0.4} ${222 - h * 0.44} Z`} fill={stem} />
      {rows.map(([dy, n], r) => Array.from({ length: n }).map((_, i) => (
        <circle key={`${r}-${i}`} cx={hx + (i - (n - 1) / 2) * 5.6} cy={top + dy} r="3.4" fill={grain} opacity={0.92 - r * 0.02} />
      )))}
    </g>
  )
}

export default function SkyHero({ mode, children }) {
  const p = SKY[mode]
  const light = p.text === 'light'
  const night = mode === 'night'
  // The sun (or moon) sits in the right half so it never crosses the text. Higher around midday.
  const sunPos = { dawn: [720, 150], day: [760, 100], dusk: [700, 152], night: [790, 96] }[mode]
  return (
    <header className={`${light ? '' : 'force-light '}relative mb-8 min-h-[15.5rem] overflow-hidden rounded-3xl border ${light ? 'border-white/10' : 'border-line'}`} style={{ background: p.top }}>
      <svg viewBox="0 0 1000 260" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={`sky-${mode}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.top} /><stop offset=".62" stopColor={p.mid} /><stop offset="1" stopColor={p.low} />
          </linearGradient>
          <radialGradient id={`glow-${mode}`}><stop offset="0" stopColor={p.glow} stopOpacity=".95" /><stop offset="1" stopColor={p.glow} stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="1000" height="260" fill={`url(#sky-${mode})`} />
        {night && [[620, 30], [700, 70], [760, 22], [900, 96], [950, 40], [560, 90], [660, 120], [880, 20]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.8 : 1.2} fill="#fff" opacity=".8" />)}
        <g className="sun-rise" style={{ transformOrigin: `${sunPos[0]}px 230px` }}>
          <circle cx={sunPos[0]} cy={sunPos[1]} r="90" fill={`url(#glow-${mode})`} />
          {night ? (
            <>
              <mask id="moon-cut"><rect x="0" y="0" width="1000" height="260" fill="#fff" /><circle cx={sunPos[0] + 9} cy={sunPos[1] - 5} r="17" fill="#000" /></mask>
              <circle cx={sunPos[0]} cy={sunPos[1]} r="20" fill={p.sun} mask="url(#moon-cut)" />
            </>
          ) : <circle cx={sunPos[0]} cy={sunPos[1]} r="26" fill={p.sun} />}
        </g>
        <path d="M0 196 C120 168 220 190 340 176 S560 150 700 178 S900 170 1000 160 V260 H0Z" fill={p.hills[0]} />
        <path d="M0 214 C140 196 260 214 420 204 S700 188 840 206 S960 202 1000 196 V260 H0Z" fill={p.hills[1]} />
        <path d="M0 232 C200 224 380 236 560 230 S860 224 1000 230 V260 H0Z" fill={p.river} />
        <path d="M500 242 q30 -5 60 0 t60 0 M680 250 q30 -5 60 0 t60 0 M80 246 q30 -5 60 0 t60 0" stroke={light ? '#fff' : '#fff'} strokeOpacity=".45" strokeWidth="2" fill="none" strokeLinecap="round" />
        <g>
          <Stalk x={868} h={118} lean={10} stem={p.hills[1]} grain={p.grain} />
          <Stalk x={914} h={142} lean={-8} stem={p.hills[1]} grain={p.grain} />
          <Stalk x={954} h={104} lean={12} stem={p.hills[1]} grain={p.grain} />
          <Stalk x={990} h={128} lean={-6} stem={p.hills[1]} grain={p.grain} />
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 sm:hidden" style={{ background: light ? 'rgba(20,21,58,.6)' : 'rgba(255,255,255,.55)' }} />
      <div className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(90deg, ${light ? 'rgba(20,21,58,.78)' : 'rgba(255,255,255,.62)'} 0%, ${light ? 'rgba(20,21,58,.5)' : 'rgba(255,255,255,.3)'} 48%, transparent 78%)` }} />
      <div className={`relative px-6 py-8 sm:px-10 sm:py-10 ${light ? 'text-white' : 'text-ink'}`}>{children}</div>
    </header>
  )
}
