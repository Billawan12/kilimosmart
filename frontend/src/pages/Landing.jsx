import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

const SMS = 'KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.'
const FLAG = ['#000000', '#DA121A', '#078930'] // South Sudan flag bands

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
const Cloud = ({ y, cls = '' }) => <g className={`cloud ${cls}`} opacity="0.85"><ellipse cx="200" cy={y} rx="70" ry="16" fill="#fff" /><ellipse cx="250" cy={y - 10} rx="40" ry="14" fill="#fff" /></g>

function HeroScene() {
  const rows = [0, 1, 2, 3]
  return (
    <svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Illustration of dawn over the Nile in South Sudan, with Jebel Kujur, an acacia tree, round thatched huts and sorghum fields" className="absolute inset-x-0 bottom-0 h-[62%] w-full">
      <g className="plx" style={{ transform: 'translateY(calc(var(--y,0) * 0.05px))' }}>
        <circle className="sun" cx="1010" cy="250" r="64" fill="#E58B3A" opacity="0.9" />
        <Cloud y={90} /><Cloud y={150} cls="slow" />
      </g>
      <g style={{ transform: 'translateY(calc(var(--y,0) * 0.12px))' }}>
        <path d="M0 330 C140 300 240 250 360 240 C470 232 540 300 650 316 C820 340 1000 300 1140 318 C1280 336 1360 320 1440 326 V520 H0Z" fill="#9C8A5C" opacity="0.8" />
        <path d="M520 316 C560 250 640 214 720 214 C800 214 870 252 910 316Z" fill="#8A7A4F" />
      </g>
      <g style={{ transform: 'translateY(calc(var(--y,0) * 0.2px))' }}>
        <path d="M0 372 C300 346 560 392 820 366 S1260 346 1440 366 V400 C1200 384 1000 410 760 396 S300 380 0 402Z" fill="#2F8FA8" opacity="0.8" />
        <path d="M0 384 C300 360 560 404 820 378 S1260 358 1440 378" fill="none" stroke="#CFEAF0" strokeWidth="3" strokeDasharray="14 34" className="flow" />
        <Acacia x={210} y={430} s={1.5} /><Tukul x={410} y={430} /><Tukul x={474} y={436} s={0.8} /><Acacia x={1200} y={432} s={1.2} /><Tukul x={1320} y={438} s={0.9} />
      </g>
      <g style={{ transform: 'translateY(calc(var(--y,0) * 0.32px))' }}>
        <path d="M0 440 H1440 V520 H0Z" fill="#7C6B3C" />
        {rows.map((r) => Array.from({ length: 26 - r * 2 }, (_, i) => {
          const x = 14 + i * (56 + r * 4) + (r % 2) * 22, y = 466 + r * 18, h = 52 + r * 12
          return <g key={`${r}-${i}`} stroke="#4D6B3A" strokeWidth={2 + r * 0.5} fill="none" strokeLinecap="round"><path d={`M${x} ${y} V${y - h}`} /><path d={`M${x} ${y - h * 0.5} q-12 -7 -20 -1 M${x} ${y - h * 0.65} q12 -7 20 -1`} /><ellipse cx={x} cy={y - h - 6} rx={4 + r} ry={9 + r * 2} fill="#8B3A1F" stroke="none" /></g>
        }))}
      </g>
    </svg>
  )
}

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
function PoolScene({ shown }) {
  return (
    <svg viewBox="0 0 520 220" role="img" aria-label="Illustration: three small sacks of sorghum combining into one larger cooperative offer" className="w-full">
      {[[60, 190], [130, 190], [200, 190]].map(([x, y], i) => <g key={x} style={{ transition: 'transform 1.2s cubic-bezier(.2,.7,.2,1)', transform: shown ? 'translateX(70px)' : 'none', transitionDelay: `${i * 120}ms` }}><Sack x={x} y={y} /></g>)}
      <path d="M300 130 h50 m-12 -12 l12 12 l-12 12" stroke="#8B3A1F" strokeWidth="4" fill="none" strokeLinecap="round" />
      <Sack x={430} y={200} s={1.9} /><Sack x={360} y={200} s={1.4} /><Sack x={485} y={200} s={1.2} />
      <text x="20" y="214" fontSize="13" fill="#4A5568">Many small lots</text><text x="370" y="214" fontSize="13" fill="#4A5568" fontWeight="700">One cooperative offer</text>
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

const FACTS = [[76, '%', 0, 'of the national staple food supply is sorghum'], [80, '%', 0, 'of households grow sorghum'], [0.98, ' t/ha', 2, 'national sorghum yield in 2022, mostly rain-fed'], [2, ' acres', 0, 'or less of sorghum on most households’ plots']]
const PLACES = [
  { n: 'Juba', s: 'Central Equatoria', scene: <JubaScene />, photo: '/images/juba.jpg', lang: 'Juba Arabic, Bari, English', crops: 'Sorghum and groundnut' },
  { n: 'Bor', s: 'Jonglei', scene: <BorScene />, photo: '/images/bor.jpg', lang: 'Dinka, Juba Arabic, English', crops: 'Sorghum and groundnut' },
]
const STEPS = [['A simulator sends readings', 'Soil moisture, temperature and an agronomic index arrive through one validated API.'], ['Rules check each reading', 'Crop limits decide. The same reading always gives the same result.'], ['The farmer gets a short text', 'It goes to a basic phone, and every message is logged.'], ['The cooperative shows buyers', 'Operators post listings. Buyers filter by county and crop.']]
const PHOTOS = [
  { src: '/images/field-oxen.jpg', alt: 'A farmer standing in front of two oxen on ploughed land, with thatched huts and a palm tree behind', cap: 'Ploughing with oxen', credit: 'Paul Sherar / Samaritan’s Purse, 2016' },
  { src: '/images/field-sorghum.jpg', alt: 'A woman holding cut sorghum heads in a field of flowering sorghum', cap: 'Sorghum, the national staple' },
  { src: '/images/field-crops.jpg', alt: 'A farmer in a wide straw hat holding a hoe in a green crop field', cap: 'Tending the crop by hand' },
  { src: '/images/field-trial.jpg', alt: 'A woman emptying a sack of fertiliser between rows of young crops in a field trial', cap: 'Applying fertiliser in a field trial' },
]
const ALERTS = [['Soil moisture low (18.5%). Irrigate or mulch if water is available.', 'Sorghum below 20% · Groundnut below 25%'], ['High temperature (38.4C). Water early or late in the day and shade seedlings if you can.', 'Sorghum above 38 °C · Groundnut above 36 °C'], ['Nutrient index low (33.0). Ask your cooperative about compost or manure.', 'Sorghum index below 30 · Groundnut below 35']]

export default function Landing() {
  const hero = useRef(null)
  const [scrolled, setScrolled] = useState(false)
  const [phoneRef, phoneShown] = useReveal(0.3)
  const [poolRef, poolShown] = useReveal(0.4)

  useEffect(() => {
    const root = document.documentElement, old = root.style.fontSize
    root.style.fontSize = 'clamp(16px, 0.5vw + 10.5px, 21px)'
    return () => { root.style.fontSize = old }
  }, [])

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        setScrolled(window.scrollY > 24)
        if (!reduced() && hero.current) hero.current.style.setProperty('--y', Math.min(window.scrollY, 900))
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [])

  return (
    <div className="scroll-smooth bg-ground text-ink">
      <header className={`sticky top-0 z-40 border-b border-line bg-ground/90 backdrop-blur ${scrolled ? 'shadow-md' : ''}`}>
        <div className={`hdr mx-auto flex max-w-7xl items-center justify-between px-6 ${scrolled ? 'h-14' : 'h-20'}`}>
          <a href="#top" className="flex items-center gap-2 font-display text-xl font-semibold" aria-label="KilimoSmart home"><BrandMark />KilimoSmart</a>
          <nav aria-label="Page" className="flex items-center gap-7 text-base font-semibold">
            {[['#places', 'Juba and Bor'], ['#field', 'In the field'], ['#why', 'Why SMS'], ['#how', 'How it works'], ['#approach', 'Our approach']].map(([h, l]) => <a key={h} href={h} className="hidden hover:underline md:inline">{l}</a>)}
            <Link to="/login" className="btn-primary">Sign in</Link>
          </nav>
        </div>
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
      </header>

      <main id="top">
        <section ref={hero} className="relative flex min-h-[calc(100svh-5.5rem)] items-center overflow-hidden" style={{ background: 'linear-gradient(135deg, #FCF3DD, #F6D8A6 70%, #EFC48C)' }}>
          <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-6 py-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:px-10">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-ink/20 bg-white/70 px-4 py-2 text-base font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-[#078930]" />Juba · Bor · South Sudan</p>
              <h1 className="mt-6 font-display text-[clamp(2.75rem,6.2vw,6rem)] font-extrabold leading-[0.98] tracking-tight">Better farm decisions. <em className="font-bold italic text-terracotta">One message</em> at a time.</h1>
              <p className="mt-7 max-w-xl text-xl leading-relaxed text-ink/85 lg:text-2xl">Soil alerts by SMS for smallholder sorghum and groundnut farmers along the Nile, and one place for cooperatives to show buyers their combined harvest.</p>
              <div className="mt-9 flex flex-wrap items-center gap-6">
                <Link to="/login" className="btn-primary px-8 py-4 text-lg">Sign in</Link>
                <a href="#why" className="text-lg font-semibold underline underline-offset-4">Why SMS, not an app</a>
              </div>
              <ul className="mt-9 flex flex-wrap gap-3 text-base font-semibold">{['Sorghum', 'Groundnut', 'Basic phones', 'English now, Juba Arabic next'].map((c) => <li key={c} className="rounded-full bg-white/60 px-4 py-1.5">{c}</li>)}</ul>
            </div>
            <div ref={phoneRef} className="relative">
              <div className="absolute -right-3 -top-3 hidden h-full w-full rounded-[2rem] border-2 border-terracotta/40 lg:block" aria-hidden="true" />
              <Photo src="/images/hero.jpg" alt="A woman standing in a field in South Sudan while others work the land behind her" className="h-[52svh] w-full rounded-[2rem] bg-[#F6D8A6] shadow-2xl sm:h-[60svh] lg:h-[min(74svh,46rem)]"><HeroScene /></Photo>
              <div className="float absolute -bottom-6 left-3 hidden w-72 rounded-[1.8rem] border-2 border-[#0f1027] bg-[#24243c] p-3 shadow-2xl sm:block lg:-left-10" role="img" aria-label="A basic phone receiving a KilimoSmart soil moisture alert">
                <div className="rounded-lg border-4 border-[#111229] bg-[#c3cfa0] p-3 font-mono text-sm leading-relaxed text-[#15221e]"><div className="mb-2 flex justify-between font-bold"><span>SMS</span><span>10:42</span></div><p className="min-h-[8.5rem]"><Typed text={SMS} start={phoneShown} /></p></div>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Sorghum in South Sudan" className="relative z-10 -mt-1 bg-night text-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map(([n, suf, d, l], i) => (
              <Reveal key={l} delay={i * 100}><p className="font-display text-5xl font-bold text-[#E6B94A] lg:text-6xl"><Count to={n} decimals={d} suffix={suf} /></p><p className="mt-2 text-lg text-white/90">{l} <sup><a href="#sources" className="underline">[1]</a></sup></p></Reveal>
            ))}
          </div>
        </section>

        <Section id="places">
          <Reveal><Kicker>The pilot</Kicker><H2>Two places on one river</H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">The prototype is built for two counties on the Nile: Juba in Central Equatoria and Bor in Jonglei. Each has its own cooperative in the demo, and each grows sorghum and groundnut.</p></Reveal>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            {PLACES.map((p, i) => (
              <Reveal key={p.n} delay={i * 150}>
                <article className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition-shadow hover:shadow-xl">
                  <Photo src={p.photo} alt={`${p.n}, ${p.s}`} className="aspect-[8/5] transition-transform duration-700 group-hover:scale-[1.03]">{p.scene}</Photo>
                  <div className="p-6"><h3 className="font-display text-3xl font-semibold">{p.n}</h3><p className="text-base font-semibold text-terracotta">{p.s}</p>
                    <dl className="mt-4 space-y-1 text-base text-muted"><div><dt className="inline font-semibold text-ink">Crops: </dt><dd className="inline">{p.crops}</dd></div><div><dt className="inline font-semibold text-ink">Languages heard: </dt><dd className="inline">{p.lang}</dd></div></dl></div>
                </article>
              </Reveal>
            ))}
          </div>
          <p className="mt-6 max-w-2xl text-base text-muted">Alerts are in English today. A Juba Arabic version comes first, written and checked by a fluent speaker, then local languages such as Bari and Dinka.</p>
        </Section>

        <Section id="field">
          <Reveal><Kicker>In the field</Kicker><H2>The people this is built for</H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">Smallholders who farm by hand and with oxen, on small plots, far from advice and buyers.</p></Reveal>
          <div className="mt-14 grid gap-5 lg:grid-cols-12">
            {[[2, 'lg:col-span-7 lg:h-[27rem]', '50% 28%'], [0, 'lg:col-span-5 lg:h-[27rem]', '30% 50%'], [3, 'lg:col-span-8 lg:h-[24rem]', '50% 55%'], [1, 'lg:col-span-4 lg:h-[24rem]', '50% 40%']].map(([idx, cls, pos], i) => {
              const p = PHOTOS[idx]
              return (
                <Reveal key={p.src} delay={i * 120} className={cls}>
                  <figure className="group relative h-72 overflow-hidden rounded-2xl border border-line bg-line sm:h-96 lg:h-full">
                    <img src={p.src} alt={p.alt} loading="lazy" style={{ objectPosition: pos }} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-6 pt-16 text-lg font-semibold text-white">
                      {p.cap}{p.credit && <span className="mt-1 block text-base font-normal text-white/90">Photo: {p.credit}</span>}
                    </figcaption>
                  </figure>
                </Reveal>
              )
            })}
          </div>
          <p className="mt-6 text-base text-muted">Photographs are credited where the source is known. Full credits are in docs/photo-credits.md in the project repository.</p>
        </Section>

        <Section id="why" className="bg-surface">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal><Kicker>Why SMS</Kicker><H2>Most people can receive a text. Few can use an app.</H2>
              <p className="mt-5 text-lg leading-relaxed text-muted lg:text-xl">At the end of 2025 South Sudan had about 5.89 million mobile connections but only 1.61 million internet users <sup><a href="#sources" className="underline">[2]</a></sup>. An app that needs a smartphone and mobile data leaves most farmers out. A short SMS reaches a basic phone with no data at all.</p>
              <div className="mt-8 space-y-6" role="img" aria-label="Bars: 48.1 percent of the population has a mobile connection, 13.2 percent use the internet"><Bar label="Mobile connections" value={48.1} color="bg-river" /><Bar label="Internet users" value={13.2} color="bg-terracotta" /></div></Reveal>
            <Reveal delay={150}>
              <Photo src="/images/market.jpg" alt="Farmers and a cooperative in South Sudan" className="rounded-2xl border border-line bg-[#F6E9CF] p-6"><div ref={poolRef}><PoolScene shown={poolShown} /></div></Photo>
              <p className="mt-3 text-center text-sm text-muted">Many small harvests become one offer buyers can find.</p>
            </Reveal>
          </div>
        </Section>

        <Section id="how" className="bg-night text-white">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal><Kicker light>How it works</Kicker><H2 light>From a field reading to a farmer’s phone</H2>
              <ol className="mt-8 space-y-5">{STEPS.map(([t, b], i) => <li key={t} className="flex gap-4"><span className="font-display text-3xl font-semibold text-[#E6B94A]">{i + 1}</span><div><h3 className="text-xl font-semibold text-white">{t}</h3><p className="text-lg text-white/90">{b}</p></div></li>)}</ol></Reveal>
            <Reveal delay={150}><div className="rounded-2xl border border-white/20 bg-white/5 p-5"><MoistureChart /></div></Reveal>
          </div>
        </Section>

        <Section>
          <Reveal><Kicker>What a farmer receives</Kicker><H2>Plain words, under 160 characters, no reply needed</H2></Reveal>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {ALERTS.map(([m, r], i) => (
              <Reveal key={m} delay={i * 120}><figure className="h-full rounded-2xl border-2 border-[#111229] bg-[#c3cfa0] p-5 font-mono text-base leading-relaxed text-[#15221e] transition-transform duration-300 hover:-translate-y-1"><blockquote>KILIMOSMART: {m} Reply not required.</blockquote><figcaption className="mt-4 border-t border-[#15221e]/30 pt-3 font-sans text-sm font-semibold">Sent when: {r}</figcaption></figure></Reveal>
            ))}
          </div>
          <p className="mt-6 max-w-2xl text-base text-muted">Limits are starting values from extension guidance. Operators can change them, and they are not certified.</p>
        </Section>

        <Section id="approach" className="bg-surface">
          <Reveal><Kicker>Our approach</Kicker><H2>Simulated data. <em className="text-terracotta">Real constraints.</em></H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">This prototype is not a deployed sensor network. It proves the logic, the workflow and the data design first, and says so plainly. Results are software verification, not a field trial.</p></Reveal>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {[['Simulated', ['Sensor readings', 'Farmer records', 'SMS delivery (sandbox or log file)']], ['Real', ['A design for basic phones and weak connectivity', 'Rule logic with starting thresholds from extension guidance', 'Operator workflows and cooperative marketing']]].map(([t, l], i) => (
              <Reveal key={t} delay={i * 120}><div className="h-full rounded-2xl border border-line bg-ground p-6"><h3 className="text-xl font-semibold">{t}</h3><ul className="mt-3 list-disc space-y-1 pl-5 text-base text-muted">{l.map((x) => <li key={x}>{x}</li>)}</ul></div></Reveal>
            ))}
          </div>
          <Reveal className="mt-10"><p className="text-base font-semibold">Where it fits</p>
            <ul className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">{['SDG 2 Zero Hunger', 'SDG 8 Decent Work and Economic Growth', 'SDG 9 Industry, Innovation and Infrastructure', 'African Union Agenda 2063, Aspiration 1', 'South Sudan CAMP and National Development Strategy'].map((c) => <li key={c} className="rounded-full border border-line bg-ground px-4 py-2">{c}</li>)}</ul></Reveal>
        </Section>

        <section id="sources" className="mx-auto max-w-7xl px-6 py-14">
          <h2 className="font-display text-2xl font-semibold">Sources</h2>
          <ol className="mt-4 space-y-2 text-base text-muted"><li>[1] Food and Agriculture Organization of the United Nations. (2023). <i>South Sudan: Hand-in-Hand Investment Forum 2023.</i> fao.org/hand-in-hand</li><li>[2] DataReportal. (2026). <i>Digital 2026: South Sudan.</i> datareportal.com/reports/digital-2026-south-sudan</li></ol>
          <p className="mt-4 text-base text-muted">Scenes on this page are illustrations, not photographs. Place names are shown only to place the pilot.</p>
        </section>
      </main>

      <footer className="bg-night text-white">
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-10 text-sm text-white/85">
          <p>KilimoSmart · SWE 4900A capstone · USIU-Africa · Fall 2026 · Madut Chan · “Kilimo” means farming in Swahili</p>
          <Link to="/login" className="font-semibold text-white underline">Sign in</Link>
        </div>
      </footer>
    </div>
  )
}
