import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

const SMS = 'KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.'
const FLAG = ['#000000', '#DA121A', '#078930'] // South Sudan flag bands

const Lite = createContext(false)

/** A photo. In lite mode it loads only when the visitor asks, which saves data and energy. */
function Pic({ src, alt, className = '', style, srcSet, sizes, loading = 'lazy', priority }) {
  const lite = useContext(Lite)
  const [asked, setAsked] = useState(false)
  if (lite && !asked) return <button type="button" onClick={() => setAsked(true)} className="flex h-full w-full items-center justify-center bg-river-soft p-4 text-center text-base font-semibold text-ink">Photo hidden to save data. Tap to load.</button>
  return <img src={src} srcSet={srcSet} sizes={sizes} alt={alt} loading={loading} decoding="async" fetchPriority={priority ? 'high' : undefined} style={style} className={className} />
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function useReveal(threshold = 0.2) {
  const ref = useRef(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setShown(true), io.disconnect()), { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, shown]
}

function Reveal({ children, delay = 0, className = '' }) {
  const [ref, shown] = useReveal(0.15)
  return <div ref={ref} className={`reveal ${shown ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>
}

function Count({ to, decimals = 0, suffix = '' }) {
  const [ref, shown] = useReveal(0.5)
  const [v, setV] = useState(reduced() ? to : 0)
  useEffect(() => {
    if (!shown || reduced()) return setV(to)
    let raf; const t0 = performance.now()
    const tick = (t) => { const p = Math.min((t - t0) / 1400, 1); setV(to * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [shown, to])
  return <span ref={ref}>{v.toFixed(decimals)}{suffix}</span>
}

function Typed({ text, start }) {
  const [n, setN] = useState(reduced() ? text.length : 0)
  useEffect(() => {
    if (!start || reduced()) return setN(text.length)
    const id = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(id), x) : x + 1)), 32)
    return () => clearInterval(id)
  }, [start, text])
  return <>{text.slice(0, n)}<span aria-hidden="true">{n < text.length ? '_' : ''}</span></>
}

function Photo({ src, alt, className = '', children }) {
  const [ok, setOk] = useState(true)
  return <div className={`relative overflow-hidden ${className}`}>{ok ? <img src={src} alt={alt} loading="lazy" onError={() => setOk(false)} className="h-full w-full object-cover" /> : children}</div>
}

function BrandMark() {
  return (
    <svg viewBox="0 0 34 34" aria-hidden="true" className="h-7 w-7 fill-none stroke-current" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 29V12M17 19c-6 0-10-3.5-10-9 6 0 10 3.5 10 9ZM17 14c5 0 9-3 9-8-5 0-9 3-9 8Z" /><path d="M7 27c6-2 14-2 20 0" />
    </svg>
  )
}

/* ---------- Illustrations (drawn in code, not photographs) ---------- */
const Acacia = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 0 C-2 -30 2 -50 -6 -78 M0 -40 C8 -52 18 -60 30 -66" stroke="#3D2B1F" strokeWidth="5" fill="none" strokeLinecap="round" />
    <ellipse cx="-4" cy="-84" rx="58" ry="14" fill="#4D6B3A" /><ellipse cx="34" cy="-70" rx="30" ry="9" fill="#5C7C45" /></g>
)
const Tukul = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><rect x="-26" y="-34" width="52" height="34" fill="#C28A55" /><path d="M-34 -32 L0 -74 L34 -32Z" fill="#8B5A2B" /><path d="M-26 -32 H26" stroke="#6B4423" strokeWidth="2" /><rect x="-8" y="-24" width="16" height="24" rx="2" fill="#4A2E18" /></g>
)
const Palm = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 0 C3 -40 -3 -80 2 -118" stroke="#6B4A2B" strokeWidth="6" fill="none" strokeLinecap="round" />
    {[-70, -35, 0, 35, 70].map((a) => <path key={a} d="M2 -118 q28 -6 44 12" stroke="#3F6B3A" strokeWidth="5" fill="none" strokeLinecap="round" transform={`rotate(${a} 2 -118)`} />)}</g>
)

function JubaScene() {
  return (
    <svg viewBox="0 0 480 300" role="img" aria-label="Illustration of Juba: Jebel Kujur hill, the Nile bridge and the river" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect width="480" height="300" fill="#F8E3B8" /><circle cx="380" cy="86" r="30" fill="#E58B3A" opacity="0.85" />
      <path d="M40 210 C90 120 170 84 250 90 C330 96 390 150 440 210Z" fill="#7E8F5E" /><path d="M140 210 C180 150 230 130 280 140 C330 150 370 180 400 210Z" fill="#6B7D4F" />
      <rect y="206" width="480" height="94" fill="#2F8FA8" /><path d="M0 232 H480 M0 262 H480" stroke="#CFEAF0" strokeWidth="2" strokeDasharray="12 26" className="flow" />
      <g fill="#3B3B4F"><rect x="30" y="190" width="420" height="9" /><path d="M60 190 Q120 150 180 190 M200 190 Q260 150 320 190 M340 190 Q380 160 420 190" stroke="#3B3B4F" strokeWidth="6" fill="none" /><rect x="118" y="199" width="8" height="40" /><rect x="258" y="199" width="8" height="40" /><rect x="378" y="199" width="8" height="40" /></g>
      <Acacia x={70} y={206} s={0.7} /><text x="16" y="286" fontSize="13" fill="#fff" fontWeight="700">Juba · Jebel Kujur and the Nile bridge</text>
    </svg>
  )
}

function BorScene() {
  return (
    <svg viewBox="0 0 480 300" role="img" aria-label="Illustration of Bor: a wide stretch of the Nile with palms, huts and a canoe" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <rect width="480" height="300" fill="#F6D8A6" /><circle cx="110" cy="92" r="32" fill="#E58B3A" opacity="0.85" />
      <path d="M0 190 C120 176 240 196 480 184 V300 H0Z" fill="#2F8FA8" /><path d="M0 214 H480 M0 250 H480" stroke="#CFEAF0" strokeWidth="2" strokeDasharray="12 26" className="flow" />
      <path d="M0 190 C120 176 240 196 480 184 V196 C240 208 120 190 0 202Z" fill="#9C8A5C" />
      <Palm x={360} y={196} s={0.9} /><Palm x={410} y={198} s={0.7} /><Tukul x={60} y={196} s={0.8} /><Tukul x={118} y={200} s={0.6} />
      <path d="M190 236 q50 22 110 0 l-8 -8 h-92Z" fill="#4A2E18" /><path d="M244 228 V204" stroke="#4A2E18" strokeWidth="3" />
      <text x="16" y="286" fontSize="13" fill="#fff" fontWeight="700">Bor · on the Nile in Jonglei</text>
    </svg>
  )
}

const Sack = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-22 0 C-26 -26 -20 -46 -10 -52 L10 -52 C20 -46 26 -26 22 0Z" fill="#D9B77A" stroke="#8B5A2B" strokeWidth="2" /><path d="M-10 -52 q10 -8 20 0" stroke="#8B5A2B" strokeWidth="3" fill="none" /></g>
)
function PoolScene() {
  const [ref, shown] = useReveal(0.4)
  return (
    <svg ref={ref} viewBox="0 0 520 252" role="img" aria-label="Illustration: three small sacks of sorghum combining into one larger cooperative offer" className="w-full">
      {[[55, 190], [120, 190], [185, 190]].map(([x, y], i) => <g key={x} style={{ opacity: shown ? 1 : 0, transition: 'opacity .8s', transitionDelay: `${i * 200}ms` }}><Sack x={x} y={y} /></g>)}
      <path d="M240 140 h55 m-14 -14 l14 14 l-14 14" stroke="#8B3A1F" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g style={{ opacity: shown ? 1 : 0, transition: 'opacity .9s 0.9s' }}><Sack x={345} y={190} s={1.25} /><Sack x={415} y={190} s={2.1} /><Sack x={485} y={190} s={1.25} /></g>
      <text x="14" y="238" fontSize="22" fill="#4A5568">Many small lots</text><text x="506" y="238" fontSize="22" fill="#4A5568" fontWeight="700" textAnchor="end">One cooperative offer</text>
    </svg>
  )
}

function MoistureChart() {
  const [ref, shown] = useReveal(0.35)
  const y = (v) => 210 - v * 3.4
  const vals = [52, 47, 43, 38, 32, 26, 21, 17]
  const pts = vals.map((v, i) => `${30 + i * 70},${y(v)}`).join(' ')
  return (
    <div ref={ref} className={shown ? 'in' : ''}>
      <svg viewBox="0 0 560 250" role="img" aria-label="Animated chart: simulated soil moisture falls from 52 to 17 percent, crosses the 20 percent sorghum alert line, and the system queues an SMS" className="w-full">
        <line x1="30" y1="214" x2="540" y2="214" stroke="#fff" strokeOpacity=".35" /><line x1="30" y1="20" x2="30" y2="214" stroke="#fff" strokeOpacity=".35" />
        <text x="38" y="34" fontSize="13" fill="#fff" fillOpacity=".85">Soil moisture (%)</text>
        <line x1="30" y1={y(20)} x2="540" y2={y(20)} stroke="#F5C2B9" strokeWidth="1.6" strokeDasharray="7 6" />
        <text x="38" y={y(20) + 18} fontSize="13" fill="#F5C2B9">Sorghum alert: below 20%</text>
        <polyline className="draw" points={pts} fill="none" stroke="#9BE3F0" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        <g className="pop" style={{ '--d': '2.1s' }}><circle className="ring" cx="472" cy={y(20) + 1} r="7" fill="#F5C2B9" /><circle cx="472" cy={y(20) + 1} r="7" fill="#F5C2B9" stroke="#1A1B3A" strokeWidth="2" /></g>
        <g className="pop" style={{ '--d': '2.5s' }}><rect x="372" y="62" width="150" height="30" rx="15" fill="#E6B94A" /><text x="447" y="82" textAnchor="middle" fontSize="14" fontWeight="700" fill="#1A1B3A">SMS queued</text></g>
      </svg>
      <p className="mt-2 text-sm text-white/80">Simulated reading, drawn to show how the rule works.</p>
    </div>
  )
}

function Bar({ label, value, color }) {
  const [ref, shown] = useReveal(0.5)
  return (
    <div ref={ref}><div className="flex justify-between text-base font-semibold"><span>{label}</span><span>{value}% of people</span></div>
      <div className="mt-2 h-5 overflow-hidden rounded-full bg-line"><div className={`bar h-5 rounded-full ${color}`} style={{ width: shown ? `${value}%` : '0%' }} /></div></div>
  )
}

const Section = ({ id, className = '', children }) => <section id={id} className={className}><div className="mx-auto max-w-7xl px-6 py-20 lg:px-10 lg:py-28">{children}</div></section>
const H2 = ({ children, light }) => <h2 className={`max-w-3xl font-display text-[clamp(2.1rem,4.2vw,3.75rem)] font-bold leading-[1.08] tracking-tight ${light ? 'text-white' : ''}`}>{children}</h2>
const Kicker = ({ children, light }) => <p className={`mb-3 text-base font-semibold ${light ? 'text-[#E6B94A]' : 'text-terracotta'}`}>{children}</p>

const FACTS = [[76, '%', 0, 'of South Sudan’s staple food is sorghum, so one dry spell is felt everywhere', '1'], [80, '%', 0, 'of households grow it, mostly on two acres or less', '1'], [0.98, ' t/ha', 2, 'national yield in 2022. There is room to grow', '1'], [13.2, '%', 1, 'use the internet, while far more people hold a basic phone', '2']]
const CHALLENGES = [['The crop tells you too late', 'By the time leaves wilt, the chance to water, mulch or change course is gone.'], ['Advice cannot be everywhere', 'Extension officers cover huge distances, and insecurity and poor roads make it harder still.'], ['Small harvests sell alone', 'One farmer’s sacks are easy to overlook. A cooperative’s combined harvest is not.']]
const STEPS = [['A field node reports', 'Soil moisture, temperature and a nutrient index arrive, and every reading is checked. Bad or unknown readings are refused and logged.'], ['The rules decide', 'Limits are set per crop. The same reading always gives the same answer, so every alert can be explained.'], ['The farmer is told', 'A short, plain SMS lands on a basic phone. No app, no data, no login.'], ['Everything is on record', 'Each alert and message is logged for the cooperative: who, what, when, and whether it went.']]
const PLACES = [
  { n: 'Juba', s: 'Central Equatoria', scene: <JubaScene />, photo: '/images/juba.webp', lang: 'Juba Arabic, Bari, English', tag: 'Pilot site 1', coop: 'Juba Farmers Cooperative (demo)' },
  { n: 'Bor', s: 'Jonglei', scene: <BorScene />, photo: '/images/bor.webp', lang: 'Dinka, Juba Arabic, English', tag: 'Pilot site 2', coop: 'Bor Farmers Cooperative (demo)' },
]
const GLANCE = [['2', 'counties'], ['20', 'demo farmers'], ['4', 'simulated field nodes']]
const PHOTOS = [
  { src: '/images/field-oxen.webp', alt: 'A farmer standing in front of two oxen on ploughed land, with thatched huts and a palm tree behind', cap: 'Ploughing with oxen', credit: 'Paul Sherar / Samaritan’s Purse, 2016' },
  { src: '/images/field-sorghum.webp', alt: 'A woman holding cut sorghum heads in a field of flowering sorghum', cap: 'Sorghum, the national staple' },
  { src: '/images/field-crops.webp', alt: 'A farmer in a wide straw hat holding a hoe in a green crop field', cap: 'Tending the crop by hand' },
  { src: '/images/field-trial.webp', alt: 'A woman emptying a sack of fertiliser between rows of young crops in a field trial', cap: 'Applying fertiliser in a field trial' },
]
const FEATURES = [
  ['Works on the phone farmers already have', 'About 48% of people have a mobile connection and 13% use the internet. An SMS needs neither a smartphone nor data.'],
  ['Speaks the language, in stages', 'English today. Juba Arabic is next, written and checked by a fluent speaker, then Bari and Dinka.'],
  ['Follows the crop and the season', 'Central Equatoria plants twice a year, roughly April to July and August to November. Each crop gets its own limits, so groundnut is never judged by sorghum’s rules.'],
  ['Run by the cooperative', 'Farmers never log in. A trusted operator registers them, tunes the rules and posts the harvest for sale.'],
  ['Private by design', 'Buyers see crop, volume and price by county. They never see a farmer’s phone number.'],
  ['Ready for real sensors', 'Readings are simulated today. A real device can use the same data format later, with no change to the rules or messages.'],
]

const NAV = [['demo', 'Try it'], ['how', 'How it works'], ['screens', 'Screens'], ['south-sudan', 'South Sudan'], ['places', 'The pilot'], ['faq', 'FAQ']]
const FOOT = [
  ['Product', [['#demo', 'Try the live demo'], ['#how', 'How it works'], ['#screens', 'The three screens'], ['#market', 'The market side']]],
  ['Made for South Sudan', [['#south-sudan', 'Basic phones'], ['#south-sudan', 'Local languages'], ['#south-sudan', 'Crops and seasons'], ['#field', 'In the field']]],
  ['The pilot', [['#places', 'Juba'], ['#places', 'Bor'], ['#places', 'Farming year'], ['#faq', 'Questions']]],
]
const FAQ = [
  ['Do farmers need a smartphone or internet?', 'No. Farmers get alerts as ordinary text messages on any phone. Only cooperative staff and buyers use the web screens.'],
  ['Is it running on real sensors?', 'Not yet. The field readings are simulated. Everything after them, the rules, messages, logs and dashboards, works as it will in the field, and real devices can plug in later through the same data format.'],
  ['Who can see a farmer’s phone number?', 'Cooperative staff, for their own farmers only. Buyers never see it.'],
  ['What language are the messages in?', 'English today. Juba Arabic is next, written and checked by a fluent speaker, then Bari and Dinka.'],
  ['Who sets the alert limits?', 'Administrators, per crop. The starting values come from extension guidance and are not certified, so they are meant to be adjusted by people who know the land.'],
  ['What if a text fails to send?', 'Every message is logged as queued, sent or failed, so staff can see exactly what went out and what did not.'],
  ['Why sorghum and groundnut?', 'Sorghum is the national staple. Groundnut is the second pilot crop, so the rules can show how different crops need different limits.'],
  ['Can I try it?', 'Yes. Use the live demo above, or sign in if you have an account.'],
]


const RULES = { Sorghum: { moist: 20, temp: 38, idx: 30 }, Groundnut: { moist: 25, temp: 36, idx: 35 } } // same limits as backend/scripts/seed_data.py
const SEV = { CRITICAL: 'bg-critical-soft text-critical', WARNING: 'bg-warn-soft text-warn' }

function Phone({ children, className = '' }) {
  return (
    <div className={`rounded-[1.7rem] border-2 border-[#0f1027] bg-[#24243c] p-3 shadow-2xl ${className}`}>
      <div className="rounded-lg border-4 border-[#111229] bg-[#c3cfa0] p-3 font-mono text-sm leading-relaxed text-[#15221e]">{children}</div>
      <div className="mx-auto mt-3 h-2.5 w-14 rounded-full bg-[#34364e]" />
    </div>
  )
}

function Slider({ label, unit, min, max, step, value, onChange }) {
  return (
    <label className="block"><span className="flex justify-between text-base font-semibold"><span>{label}</span><span className="font-mono">{value}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} className="mt-2 w-full accent-[#0E7490]" /></label>
  )
}

function RuleDemo() {
  const [crop, setCrop] = useState('Sorghum')
  const [m, setM] = useState(32), [t, setT] = useState(33), [ix, setIx] = useState(60)
  const r = RULES[crop], alerts = []
  if (m < r.moist) alerts.push({ sev: 'CRITICAL', rule: `Soil moisture below ${r.moist}%`, msg: `KILIMOSMART: Soil moisture low (${m.toFixed(1)}%). Irrigate or mulch if water is available. Reply not required.` })
  if (t > r.temp) alerts.push({ sev: 'WARNING', rule: `Temperature above ${r.temp} °C`, msg: `KILIMOSMART: High temperature (${t.toFixed(1)}C). Water early or late in the day and shade seedlings if you can. Reply not required.` })
  if (ix < r.idx) alerts.push({ sev: 'WARNING', rule: `Nutrient index below ${r.idx}`, msg: `KILIMOSMART: Nutrient index low (${ix.toFixed(1)}). Ask your cooperative about compost or manure. Reply not required.` })
  const preset = (a, b, c) => () => { setM(a); setT(b); setIx(c) }
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.1fr_.9fr]">
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm lg:p-8">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Crop">{Object.keys(RULES).map((c) => <button key={c} type="button" aria-pressed={crop === c} onClick={() => setCrop(c)} className={`rounded-full border px-5 py-2 text-base font-semibold transition-colors ${crop === c ? 'border-river bg-river text-white' : 'border-line bg-ground hover:bg-river-soft'}`}>{c}</button>)}</div>
        <div className="mt-7 space-y-6">
          <Slider label="Soil moisture" unit="%" min={0} max={60} step={0.5} value={m} onChange={setM} />
          <Slider label="Temperature" unit=" °C" min={20} max={45} step={0.5} value={t} onChange={setT} />
          <Slider label="Nutrient index (simulated)" unit="" min={0} max={100} step={1} value={ix} onChange={setIx} />
        </div>
        <div className="mt-7 flex flex-wrap gap-2 text-base"><span className="py-2 font-semibold">Try:</span>
          {[['A dry spell', preset(17, 34, 60)], ['A heatwave', preset(35, 41, 60)], ['Hungry soil', preset(35, 33, 22)], ['All good', preset(32, 33, 60)]].map(([l, f]) => <button key={l} type="button" onClick={f} className="rounded-full border border-line bg-ground px-4 py-2 font-semibold hover:bg-river-soft">{l}</button>)}</div>
        <ul className="mt-7 space-y-2 text-base" aria-live="polite">
          {alerts.length === 0 && <li className="text-muted">No rule fires. The farmer’s phone stays quiet.</li>}
          {alerts.map((a) => <li key={a.rule} className="flex items-center gap-3"><span className={`rounded px-2 py-0.5 text-sm font-semibold ${SEV[a.sev]}`}>{a.sev[0] + a.sev.slice(1).toLowerCase()}</span><span>{a.rule}</span></li>)}
        </ul>
      </div>
      <div className="mx-auto w-full max-w-xs">
        <Phone><div className="mb-2 flex justify-between text-xs font-bold"><span>SMS</span><span>10:42</span></div>
          <div className="min-h-[15rem] space-y-3" aria-live="polite">
            {alerts.length === 0 ? <p className="pt-16 text-center text-base">No new messages.</p> : alerts.map((a) => <div key={a.rule} className="rounded border border-[#15221e]/40 bg-[#d3dcb2] p-2 text-xs"><p>{a.msg}</p><p className="mt-1 text-right font-bold">{a.msg.length}/160</p></div>)}
          </div></Phone>
        <p className="mt-4 text-center text-base text-muted">Same limits as the real rule engine. The system is built to hold a repeat alert for 24 hours so farmers are not flooded.</p>
      </div>
    </div>
  )
}

const OP_ROWS = [['10:42', 'Achol A. ••0001', 'Soil moisture low (18.5%)', 'Sent'], ['11:40', 'Deng B. ••0002', 'Nutrient index low (33.0)', 'Queued'], ['13:05', 'Majok M. ••0102', 'High temperature (38.4C)', 'Sent']]
const BUY_ROWS = [['Sorghum', 'Juba', '4,200', '850'], ['Groundnut', 'Juba', '1,300', '2,100'], ['Sorghum', 'Bor', '5,600', '780']]
const TABS = [
  { id: 'farmer', label: 'The farmer’s phone', points: ['Short, plain-language alerts', 'Works on any phone that can receive a text', 'No sign-in, no app, no data'], mock: () => <Phone className="mx-auto w-64"><div className="mb-2 flex justify-between text-xs font-bold"><span>SMS</span><span>10:42</span></div><p className="min-h-[9rem] text-xs">{SMS}</p></Phone> },
  { id: 'operator', label: 'The operator’s dashboard', points: ['Register farmers and field nodes', 'Tune alert limits per crop', 'Read every message sent, with its status', 'Post the cooperative’s harvest for sale'], mock: () => (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-lg"><div className="flex items-center gap-1.5 border-b border-line bg-ground px-4 py-2.5">{['#DA121A', '#E6B94A', '#078930'].map((c) => <span key={c} className="h-3 w-3 rounded-full" style={{ background: c }} />)}<span className="ml-3 text-sm font-semibold">SMS log · Juba cooperative</span></div>
      <table className="w-full text-left text-sm"><caption className="sr-only">Sample SMS log</caption><thead className="bg-ground"><tr>{['When', 'Farmer', 'Message', 'Status'].map((h) => <th key={h} scope="col" className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{OP_ROWS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className="px-4 py-3">{i === 3 ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${c === 'Sent' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>{c}</span> : c}</td>)}</tr>)}</tbody></table>
      <p className="border-t border-line px-4 py-2 text-xs text-muted">Demo data</p></div>) },
  { id: 'buyer', label: 'The buyer’s marketplace', points: ['See pooled supply by county and crop', 'Prices in South Sudanese pounds per kg', 'Never sees a farmer’s phone number'], mock: () => (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-lg"><div className="flex flex-wrap items-center gap-2 border-b border-line bg-ground px-4 py-3 text-sm font-semibold">{['All counties', 'Juba', 'Bor', 'All crops'].map((c, i) => <span key={c} className={`rounded-full border px-3 py-1 ${i === 0 ? 'border-river bg-river text-white' : 'border-line bg-surface'}`}>{c}</span>)}</div>
      <table className="w-full text-left text-sm"><caption className="sr-only">Sample inventory</caption><thead className="bg-ground"><tr>{['Crop', 'County', 'Volume (kg)', 'SSP per kg'].map((h) => <th key={h} scope="col" className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{BUY_ROWS.map((r) => <tr key={r.join()}>{r.map((c, i) => <td key={i} className="px-4 py-3">{c}</td>)}</tr>)}</tbody></table>
      <p className="border-t border-line px-4 py-2 text-xs text-muted">Demo data</p></div>) },
]

function SeasonBar() {
  const [ref, shown] = useReveal(0.4)
  const M = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
  const cls = (i) => (i >= 3 && i <= 6 ? 'bg-river' : i >= 7 && i <= 10 ? 'bg-terracotta' : i === 11 ? 'bg-terracotta/40' : 'bg-line')
  return (
    <div ref={ref} className="rounded-2xl border border-line bg-ground p-6 shadow-sm lg:p-8">
      <h3 className="font-display text-2xl font-semibold">Juba’s farming year</h3>
      <p className="mt-2 max-w-3xl text-lg leading-relaxed text-muted">Central Equatoria plants twice a year: roughly April to July, then August to November. Sorghum takes three to six months from sowing to harvest, depending on the variety. Alerts matter most while crops are growing.</p>
      <div className="mt-6 grid grid-cols-12 gap-1.5" role="img" aria-label="Calendar: first planting season April to July, second season August to November, extending to December for groundnut">
        {M.map((m, i) => <div key={i}><div className={`h-10 rounded-md ${cls(i)}`} style={{ transformOrigin: 'left', transform: shown ? 'scaleX(1)' : 'scaleX(0)', transition: `transform .6s ${i * 70}ms cubic-bezier(.2,.7,.2,1)` }} /><p className="mt-1 text-center text-sm font-semibold">{m}</p></div>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-base">
        <span><i className="mr-2 inline-block h-3 w-3 rounded-sm bg-river" />First season</span>
        <span><i className="mr-2 inline-block h-3 w-3 rounded-sm bg-terracotta" />Second season</span>
        <span><i className="mr-2 inline-block h-3 w-3 rounded-sm bg-terracotta/40" />Groundnut’s second season runs into December</span>
      </div>
      <p className="mt-3 text-sm text-muted">Sources: FAO (2009); Radio Tamazuj (2024).</p>
    </div>
  )
}

function Tile({ src, alt, cap, pos = '50% 50%', className = '' }) {
  return (
    <figure className={`group relative h-full min-h-[16rem] overflow-hidden rounded-2xl shadow-lg ${className}`}>
      <Pic src={src} alt={alt} style={{ objectPosition: pos }} className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
      <figcaption className="absolute bottom-4 left-4 rounded-full bg-white/95 px-4 py-2 text-base font-semibold">{cap}</figcaption>
    </figure>
  )
}

function Screens() {
  const [tab, setTab] = useState('operator')
  const cur = TABS.find((t) => t.id === tab)
  return (
    <div>
      <div role="tablist" aria-label="Screens" className="flex flex-wrap gap-2">{TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-full border px-5 py-2.5 text-base font-semibold transition-colors ${tab === t.id ? 'border-night bg-night text-white' : 'border-line bg-surface hover:bg-river-soft'}`}>{t.label}</button>)}</div>
      <div key={tab} role="tabpanel" className="mt-10 grid items-center gap-10 lg:grid-cols-[.8fr_1.2fr]" style={{ animation: 'rise .6s both' }}>
        <ul className="space-y-4">{cur.points.map((pt) => <li key={pt} className="flex gap-3 text-xl"><span className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-terracotta" />{pt}</li>)}</ul>
        <div>{cur.mock()}</div>
      </div>
    </div>
  )
}

export default function Landing() {
  const [scrolled, setScrolled] = useState(false)
  const [phoneRef, phoneShown] = useReveal(0.3)
  const [lite, setLite] = useState(() => typeof navigator !== 'undefined' && Boolean(navigator.connection && navigator.connection.saveData))
  const [kb, setKb] = useState(0)
  const [menu, setMenu] = useState(false)
  const [active, setActive] = useState('')
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    const measure = () => setKb(Math.round(performance.getEntriesByType('resource').reduce((n, r) => n + (r.encodedBodySize || r.transferSize || 0), 0) / 1024))
    if (document.readyState === 'complete') measure(); else window.addEventListener('load', measure, { once: true })
  }, [lite])
  useEffect(() => {
    const on = () => { setScrolled(window.scrollY > 24); const h = document.documentElement.scrollHeight - window.innerHeight; setProgress(h > 0 ? Math.min(100, (window.scrollY / h) * 100) : 0); const f = document.getElementById('faq'); if (window.scrollY < 300 || (f && f.getBoundingClientRect().bottom < window.innerHeight * 0.4)) setActive('') }
    on(); window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  useEffect(() => {
    const els = NAV.map(([id]) => document.getElementById(id)).filter(Boolean)
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-35% 0px -60% 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && setMenu(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  return (
    <Lite.Provider value={lite}>
    <div className={`scroll-smooth bg-ground text-ink ${lite ? 'lite' : ''}`}>
      <header className={`sticky top-0 z-40 border-b border-line bg-ground/90 backdrop-blur ${scrolled ? 'shadow-md' : ''}`}>
        <div className={`hdr mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 lg:px-10 ${scrolled ? 'h-16' : 'h-20'}`}>
          <a href="#top" className="flex items-center gap-3" aria-label="KilimoSmart home">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-night text-white"><BrandMark /></span>
            <span className="leading-tight"><span className="block font-display text-xl font-bold">KilimoSmart</span><span className="hidden text-sm text-muted sm:block">SMS-first farm advice</span></span>
          </a>
          <nav aria-label="Primary" className="hidden items-center gap-1 rounded-full border border-line bg-white/80 p-1.5 shadow-sm xl:flex">
            {NAV.map(([id, l]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined} className={`rounded-full px-4 py-2 text-base font-semibold transition-colors ${active === id ? 'bg-night text-white' : 'text-ink hover:bg-river-soft'}`}>{l}</a>)}
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/login" className="btn-primary shrink-0 whitespace-nowrap px-5 py-2.5 text-base sm:px-6">Sign in</Link>
            <button type="button" aria-expanded={menu} aria-controls="mobile-menu" aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)} className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-white xl:hidden">
              <svg viewBox="0 0 24 24" className="h-6 w-6 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{menu ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
            </button>
          </div>
        </div>
        {menu && (
          <nav id="mobile-menu" aria-label="Primary mobile" className="border-t border-line bg-ground px-6 pb-6 pt-2 xl:hidden">
            <ul>{NAV.map(([id, l]) => <li key={id} className="border-b border-line last:border-0"><a href={`#${id}`} onClick={() => setMenu(false)} aria-current={active === id ? 'true' : undefined} className={`flex items-center justify-between py-4 text-xl font-semibold ${active === id ? 'text-terracotta' : ''}`}>{l}<span aria-hidden="true" className="text-muted">→</span></a></li>)}</ul>
          </nav>
        )}
        <div className="h-0.5" aria-hidden="true"><div className="h-0.5 bg-terracotta" style={{ width: `${progress}%` }} /></div>
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
      </header>

      <main id="top">
        <section className="relative isolate overflow-hidden bg-night text-white" style={{ height: 'min(calc(100svh - 5.5rem), 54rem)', minHeight: '34rem' }}>
          {!lite && <Pic priority loading="eager" src="/images/hero.webp" srcSet="/images/hero-800.webp 800w, /images/hero.webp 1200w" sizes="100vw" alt="A woman standing in a field in South Sudan while others work the land behind her" className="kenburns absolute inset-0 -z-20 h-full w-full object-cover object-[50%_60%] md:object-[0%_60%]" />}
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night/90 via-night/55 to-night/15 md:bg-gradient-to-r md:from-night/90 md:via-night/50 md:to-transparent" />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-night/60 to-transparent" />
          <div className="mx-auto flex h-full max-w-7xl items-end px-6 pb-24 lg:px-10 lg:pb-32">
            <div className="max-w-[34rem]">
              <p className="rise inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/15 px-4 py-1.5 text-base font-semibold backdrop-blur"><span className="h-2.5 w-2.5 rounded-full bg-[#3DD16F]" />Prototype · Juba and Bor</p>
              <h1 className="rise mt-5 font-display text-[clamp(2.4rem,4.6vw,4.25rem)] font-extrabold leading-[1.03] tracking-tight text-white" style={{ '--d': '.15s' }}>Your field <em className="font-bold italic text-[#F4B676]">texts you</em> first.</h1>
              <p className="rise mt-5 max-w-lg text-lg leading-relaxed text-white/90 lg:text-xl" style={{ '--d': '.3s' }}>KilimoSmart watches soil moisture and heat, and sends a short SMS to the farmer’s basic phone the moment a crop needs attention. Cooperatives see it all in one place, and sell their harvest together.</p>
              <div className="rise mt-7 flex flex-wrap items-center gap-6" style={{ '--d': '.45s' }}>
                <a href="#demo" className="btn-primary px-7 py-3 text-lg">Try the live demo</a>
                <Link to="/login" className="text-lg font-semibold text-white underline underline-offset-4">Sign in</Link>
              </div>
            </div>
          </div>
          <div ref={phoneRef} className="float absolute bottom-24 right-[5%] z-10 hidden w-64 md:block lg:bottom-32 lg:right-[8%]" role="img" aria-label="A basic phone receiving a KilimoSmart soil moisture alert">
            <Phone><div className="mb-2 flex justify-between text-xs font-bold"><span>SMS</span><span>10:42</span></div><p className="min-h-[7.5rem] text-xs"><Typed text={SMS} start={phoneShown} /></p></Phone>
          </div>
        </section>

        <section aria-label="South Sudan in numbers" className="relative z-20 -mt-16 px-6 lg:px-10">
          <div className="mx-auto max-w-7xl rounded-2xl bg-night p-8 text-white shadow-2xl lg:p-10">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {FACTS.map(([n, suf, d, l], i) => <Reveal key={l} delay={i * 100}><p className="font-display text-5xl font-bold text-[#E6B94A]"><Count to={n} decimals={d} suffix={suf} /></p><p className="mt-2 text-lg text-white/90">{l}</p></Reveal>)}
            </div>
            <p className="mt-8 text-sm text-white/75">Figures: FAO (2023) and DataReportal (2026).</p>
          </div>
        </section>

        <Section id="problem">
          <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_.85fr] lg:gap-16">
            <Reveal><Kicker>Every season</Kicker><H2>Three things go wrong. We fix them.</H2>
              <ul className="mt-8 space-y-6">{CHALLENGES.map(([t, b]) => <li key={t} className="flex gap-4"><span className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-terracotta" /><div><h3 className="text-xl font-semibold">{t}</h3><p className="mt-1 text-lg leading-relaxed text-muted">{b}</p></div></li>)}</ul></Reveal>
            <Reveal delay={150}><figure className="relative lg:ml-6"><div className="aspect-[4/5] max-h-[34rem] w-full overflow-hidden rounded-2xl shadow-xl"><Pic src="/images/field-crops.webp" alt={PHOTOS[2].alt} className="h-full w-full object-cover object-[50%_30%]" /></div>
              <div className="absolute -left-4 top-10 z-10 w-64 rounded-xl border border-line bg-white p-4 shadow-2xl sm:-left-10" role="note"><p className="text-sm font-semibold text-terracotta">SMS sent · 10:42</p><p className="mt-1 text-base font-semibold">Soil moisture low (18.5%)</p><p className="text-sm text-muted">Example alert, simulated reading</p></div>
              <figcaption className="absolute bottom-4 left-4 rounded-full bg-white/95 px-4 py-2 text-base font-semibold">Tending the crop by hand</figcaption></figure></Reveal>
          </div>
        </Section>

        <Section id="demo" className="bg-surface">
          <Reveal><Kicker>Try it</Kicker><H2>Be the field. Watch the alert fire.</H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">Drag the sliders like the weather is changing. This is the rule engine thinking, with the same limits the real system uses.</p></Reveal>
          <div className="mt-12"><RuleDemo /></div>
        </Section>

        <Section id="how" className="bg-night text-white">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal><Kicker light>Under the hood</Kicker><H2 light>The minute after a reading</H2>
              <ol className="mt-8 space-y-6">{STEPS.map(([t, b], i) => <li key={t} className="flex gap-4"><span className="w-9 shrink-0 font-display text-3xl font-bold leading-none text-[#E6B94A]">{i + 1}</span><div><h3 className="text-xl font-semibold text-white">{t}</h3><p className="mt-1 text-lg text-white/90">{b}</p></div></li>)}</ol></Reveal>
            <Reveal delay={150}><div className="rounded-2xl border border-white/20 bg-white/5 p-5"><MoistureChart /></div></Reveal>
          </div>
        </Section>

        <Section id="screens">
          <Reveal><Kicker>One system, three screens</Kicker><H2>Everyone sees what they need. Nothing more.</H2></Reveal>
          <div className="mt-10"><Screens /></div>
        </Section>

        <Section id="market">
          <div className="grid items-center gap-14 lg:grid-cols-[1.1fr_.9fr]">
            <Reveal>
              <figure className="relative pb-12 lg:pr-6">
                <div className="aspect-[16/10] overflow-hidden rounded-2xl shadow-xl"><Pic src="/images/market.webp" alt="Two women selling grains and spices at a market stall" className="h-full w-full object-cover" /></div>
                <div className="absolute bottom-0 right-0 w-72 rounded-xl bg-[#F6E9CF] p-3 shadow-2xl lg:-right-2"><PoolScene /></div>
              </figure>
            </Reveal>
            <Reveal delay={150}><Kicker>The market side</Kicker><H2>Many small lots, one offer</H2>
              <p className="mt-5 text-lg leading-relaxed text-muted lg:text-xl">Alone, a farmer’s sacks are easy to overlook. Together, a cooperative can list tonnes. Buyers filter by county and crop and see prices in South Sudanese pounds per kilogram.</p>
              <ul className="mt-6 space-y-3 text-lg">{['Operators post listings for the whole cooperative', 'Buyers filter by county and crop', 'Farmers’ phone numbers stay private'].map((t) => <li key={t} className="flex gap-3"><span className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-terracotta" />{t}</li>)}</ul></Reveal>
          </div>
        </Section>

        <Section id="south-sudan" className="bg-surface">
          <Reveal><Kicker>Made for South Sudan</Kicker><H2>Built around how farming really works here</H2></Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[{ f: 0 }, { f: 1 }, { photo: ['/images/field-weeding.webp', 'A woman crouching to weed a field of young crops by hand', 'Weeding by hand', '40% 50%'], cls: 'lg:row-span-2' }, { f: 2 }, { f: 3 }, { f: 4 }, { f: 5 }, { photo: ['/images/field-hoe.webp', 'A man bending over a hoe in a green field with trees behind', 'Working the land'] }].map((c, i) => (
              <Reveal key={i} delay={(i % 3) * 100} className={c.cls || ''}>
                {c.photo
                  ? <Tile src={c.photo[0]} alt={c.photo[1]} cap={c.photo[2]} pos={c.photo[3]} />
                  : <div className="h-full rounded-2xl border border-line bg-ground p-7 transition-transform duration-300 hover:-translate-y-1"><span className="mb-4 block h-1.5 w-12 rounded-full bg-terracotta" /><h3 className="text-xl font-semibold">{FEATURES[c.f][0]}</h3><p className="mt-2 text-lg leading-relaxed text-muted">{FEATURES[c.f][1]}</p></div>}
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-10">
            <div className="grid gap-6 md:grid-cols-2">
              <p className="rounded-2xl bg-night p-7 text-lg leading-relaxed text-white/90 lg:text-xl"><span className="font-semibold text-[#E6B94A]">Why groundnut?</span> In 2024 the Central Equatoria cabinet declared a groundnut growing year, pointing to groundnut’s fit with the state’s lands and a second planting season from August to December (Radio Tamazuj, 2024). KilimoSmart pairs it with sorghum, the national staple, so the rules can show how different crops need different limits.</p>
              <div className="relative min-h-[18rem] overflow-hidden rounded-2xl">
                <Pic src="/images/rice-seedlings.webp" alt="A woman holding a bunch of young rice seedlings beside flooded paddies" className="absolute inset-0 h-full w-full object-cover object-[50%_30%]" />
                <div className="absolute inset-0 bg-gradient-to-t from-night/95 via-night/55 to-night/15" />
                <div className="relative flex h-full min-h-[18rem] flex-col justify-end p-7 text-white"><p className="font-semibold text-[#E6B94A]">Room to grow</p><p className="mt-2 text-lg leading-relaxed lg:text-xl">More crops, same system. Rice is one of South Sudan’s four priority value chains (FAO, 2023), and a new crop only needs its own limits in the rules table.</p></div>
              </div>
            </div>
          </Reveal>
        </Section>

        <Section id="places" className="relative isolate overflow-hidden bg-surface">
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" viewBox="0 0 1200 800" preserveAspectRatio="none">
            <path d="M-50 120 C250 40 350 260 620 200 S980 80 1250 260" fill="none" stroke="#2F8FA8" strokeOpacity=".13" strokeWidth="46" strokeLinecap="round" />
            <path d="M-50 660 C300 580 420 780 700 700 S1020 580 1250 720" fill="none" stroke="#E6B94A" strokeOpacity=".18" strokeWidth="34" strokeLinecap="round" />
          </svg>
          <div className="flex flex-wrap items-end justify-between gap-10 lg:flex-nowrap">
            <Reveal className="lg:max-w-lg"><Kicker>The pilot</Kicker><H2>Starting in Juba and Bor</H2>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted lg:text-xl">Two counties on the Nile, one cooperative in each, growing sorghum and groundnut.</p></Reveal>
            <Reveal delay={150}><dl className="grid grid-cols-3 gap-3">{GLANCE.map(([n, l]) => <div key={l} className="rounded-2xl border border-line bg-white/80 px-4 py-4 text-center shadow-sm backdrop-blur"><dt className="font-display text-4xl font-bold text-terracotta">{n}</dt><dd className="mt-1 text-base text-muted">{l}</dd></div>)}</dl></Reveal>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            {PLACES.map((p, i) => (
              <Reveal key={p.n} delay={i * 150}>
                <article className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-md transition-shadow hover:shadow-xl">
                  <div className="relative">
                    <Photo src={p.photo} alt={`${p.n}, ${p.s}`} className="aspect-[8/5] transition-transform duration-700 group-hover:scale-[1.03]">{p.scene}</Photo>
                    <span className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-sm font-semibold shadow">{p.tag}</span>
                  </div>
                  <div className="p-6">
                    <h3 className="font-display text-3xl font-semibold">{p.n}</h3><p className="text-lg font-semibold text-terracotta">{p.s}</p>
                    <dl className="mt-5 grid grid-cols-2 gap-3">{[['Demo farmers', '10'], ['Field nodes', '2, simulated'], ['Cooperative', p.coop], ['Crops', 'Sorghum, groundnut']].map(([k, v]) => <div key={k} className="rounded-xl bg-ground p-3"><dt className="text-sm text-muted">{k}</dt><dd className="mt-0.5 text-base font-semibold leading-snug">{v}</dd></div>)}</dl>
                    <p className="mt-4 text-lg text-muted"><span className="font-semibold text-ink">Languages heard: </span>{p.lang}</p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-8"><SeasonBar /></Reveal>
        </Section>

        <Section id="field" className="bg-surface">
          <Reveal><Kicker>In the field</Kicker><H2>The people this is built for</H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">Smallholders who farm by hand and with oxen, on small plots, far from advice and buyers.</p></Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[[0, '35% 50%'], [1, '50% 35%'], [3, '50% 55%']].map(([idx, pos], i) => {
              const p = PHOTOS[idx]
              return (
                <Reveal key={p.src} delay={i * 120} className={i === 1 ? 'md:mt-12' : ''}>
                  <figure className="group relative h-72 overflow-hidden rounded-2xl border border-line bg-line shadow-lg lg:h-80">
                    <Pic src={p.src} alt={p.alt} style={{ objectPosition: pos }} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5 pt-14 text-lg font-semibold text-white">{p.cap}{p.credit && <span className="mt-1 block text-base font-normal text-white/90">Photo: {p.credit}</span>}</figcaption>
                  </figure>
                </Reveal>
              )
            })}
          </div>
        </Section>

        <Section id="approach">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <Reveal><Kicker>Where it stands</Kicker><H2>A working prototype with <em className="text-terracotta">simulated sensors</em></H2>
              <p className="mt-5 text-lg leading-relaxed text-muted lg:text-xl">The sign-in, the rules, the messages and the dashboards all work the way they will in the field. The field readings are simulated for now, and swapping in real devices does not change the rest.</p></Reveal>
            <Reveal delay={150}><div className="grid gap-4 sm:grid-cols-2">
              {[['Simulated for now', ['Sensor readings', 'Farmer records', 'SMS delivery (sandbox or log file)']], ['Real and working', ['Rule logic and alert messages', 'Sign-in and role-based access', 'Operator and buyer screens']]].map(([t, l]) => <div key={t} className="rounded-2xl border border-line bg-surface p-6"><h3 className="text-xl font-semibold">{t}</h3><ul className="mt-3 list-disc space-y-1 pl-5 text-lg text-muted">{l.map((x) => <li key={x}>{x}</li>)}</ul></div>)}
            </div></Reveal>
          </div>
          <p className="mt-10 text-base text-muted">Aligned with UN Sustainable Development Goals 2, 8 and 9, African Union Agenda 2063 (Aspiration 1) and South Sudan’s Comprehensive Agriculture Master Plan.</p>
        </Section>

        <section className="pb-4">
          <div className="relative h-[22rem] overflow-hidden lg:h-[32rem]">
            <Pic src="/images/women-rice.webp" alt="A long line of women farmers standing with their arms raised in front of a flooded rice field" className="h-full w-full object-cover object-[50%_40%]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/55 to-transparent" />
            <p className="absolute bottom-3 right-4 text-sm text-white">Photo: Peter Caton</p>
          </div>
          <div className="relative z-10 mx-auto -mt-20 max-w-7xl px-6 lg:px-10">
            <Reveal><div className="max-w-xl rounded-2xl bg-white p-8 shadow-2xl lg:p-10"><h2 className="font-display text-[clamp(2rem,3.6vw,3.25rem)] font-bold leading-[1.08]">Smallholders are stronger together.</h2>
              <p className="mt-4 text-lg leading-relaxed text-muted lg:text-xl">A cooperative sees every farm, every alert and every sack in one place, and speaks to buyers with one voice.</p></div></Reveal>
          </div>
        </section>

        <Section id="faq">
          <Reveal><Kicker>Questions</Kicker><H2>Quick answers</H2></Reveal>
          <div className="mt-10 grid items-start gap-4 lg:grid-cols-2 lg:gap-x-8">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-2xl border border-line bg-surface p-6 transition-shadow open:shadow-md">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-xl font-semibold [&::-webkit-details-marker]:hidden">{q}<span className="text-3xl font-normal leading-none text-terracotta transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary>
                <p className="mt-3 text-lg leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </Section>

        <section className="relative isolate overflow-hidden bg-night text-white">
          {!lite && <Pic src="/images/2023-04-04-ethiopia-grains.jpg" srcSet="/2023-04-04-ethiopia-grains.jpg 800w, /images/2023-04-04-ethiopia-grains.jpg 1200w" sizes="100vw" alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[50%_38%]" />}
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night/95 via-night/70 to-night/15" />
          <div className="mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
            <Reveal>
              <h2 className="max-w-xl font-display text-[clamp(2.25rem,4.4vw,4rem)] font-extrabold leading-[1.05] text-white">Ready to see it work?</h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-white/90 lg:text-xl">Open the operator and buyer screens and try the system for yourself.</p>
              <div className="mt-8 flex flex-wrap items-center gap-6">
                <Link to="/login" className="rounded-md bg-white px-8 py-4 text-lg font-semibold text-terracotta hover:bg-ground">Sign in</Link>
                <a href="#demo" className="text-lg font-semibold text-white underline underline-offset-4">Try the live demo first</a>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="bg-night text-white">
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
        <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 lg:px-10">
          <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <a href="#top" className="flex items-center gap-3" aria-label="Back to top"><span className="grid h-11 w-11 place-items-center rounded-xl bg-white/10"><BrandMark /></span><span className="font-display text-2xl font-bold">KilimoSmart</span></a>
              <p className="mt-5 max-w-sm text-lg leading-relaxed text-white/85">Soil alerts by SMS for smallholder farmers, and one place for cooperatives to sell their harvest together.</p>
              <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/25 px-4 py-1.5 text-base"><span className="h-2.5 w-2.5 rounded-full bg-[#3DD16F]" />Prototype · simulated sensors</p>
              <p className="mt-5 text-base text-white/75">“Kilimo” means farming in Swahili.</p>
            </div>
            {FOOT.map(([h, links]) => (
              <nav key={h} aria-label={h}>
                <h3 className="text-base font-semibold text-[#E6B94A]">{h}</h3>
                <ul className="mt-4 space-y-3 text-lg">{links.map(([href, l]) => <li key={l}><a href={href} className="text-white/90 underline-offset-4 hover:text-white hover:underline">{l}</a></li>)}</ul>
              </nav>
            ))}
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-5 border-t border-white/20 pt-6 text-base text-white/80">
            <p>© 2026 KilimoSmart · South Sudan · Designed and built by Madut Chan</p>
            <div className="flex flex-wrap items-center gap-5">
              <span>English{kb > 0 ? ` · ${kb} KB page` : ''}</span>
              <button type="button" aria-pressed={lite} onClick={() => setLite(!lite)} className="rounded-md border border-white/40 px-4 py-2 font-semibold hover:bg-white/10">{lite ? 'Lite mode: on' : 'Lite mode: off'}</button>
              <Link to="/login" className="rounded-md bg-white px-5 py-2 font-semibold text-night hover:bg-ground">Sign in</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </Lite.Provider>
  )
}
