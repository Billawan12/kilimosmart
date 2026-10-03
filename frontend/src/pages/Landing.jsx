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
    <svg ref={ref} viewBox="0 0 520 230" role="img" aria-label="Illustration: three small sacks of sorghum combining into one larger cooperative offer" className="w-full">
      {[[55, 190], [120, 190], [185, 190]].map(([x, y], i) => <g key={x} style={{ opacity: shown ? 1 : 0, transition: 'opacity .8s', transitionDelay: `${i * 200}ms` }}><Sack x={x} y={y} /></g>)}
      <path d="M240 140 h55 m-14 -14 l14 14 l-14 14" stroke="#8B3A1F" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g style={{ opacity: shown ? 1 : 0, transition: 'opacity .9s 0.9s' }}><Sack x={345} y={190} s={1.25} /><Sack x={415} y={190} s={2.1} /><Sack x={485} y={190} s={1.25} /></g>
      <text x="20" y="218" fontSize="14" fill="#4A5568">Many small lots</text><text x="330" y="218" fontSize="14" fill="#4A5568" fontWeight="700">One cooperative offer</text>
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
const CHALLENGES = [['Stress shows too late', 'Farmers usually notice drought or heat stress when plants already wilt, when it is hard to irrigate, mulch or change practice.'], ['Advice does not reach every farm', 'Extension staff cannot visit every plot, and insecurity, poor roads and few staff limit even basic coverage.'], ['Small harvests sell alone', 'Limited storage, high post-harvest losses and poor roads leave individual farmers with little to bargain with.']]
const STEPS = [['A simulator sends readings', 'Soil moisture, temperature and an agronomic index arrive through one validated API.'], ['Rules check each reading', 'Crop limits decide. The same reading always gives the same result.'], ['The farmer gets a short text', 'It goes to a basic phone, and every message is logged.'], ['The cooperative shows buyers', 'Operators post listings. Buyers filter by county and crop.']]
const PHOTOS = [
  { src: '/images/field-oxen.jpg', alt: 'A farmer standing in front of two oxen on ploughed land, with thatched huts and a palm tree behind', cap: 'Ploughing with oxen', credit: 'Paul Sherar / Samaritan’s Purse, 2016' },
  { src: '/images/field-sorghum.jpg', alt: 'A woman holding cut sorghum heads in a field of flowering sorghum', cap: 'Sorghum, the national staple' },
  { src: '/images/field-crops.jpg', alt: 'A farmer in a wide straw hat holding a hoe in a green crop field', cap: 'Tending the crop by hand' },
  { src: '/images/field-trial.jpg', alt: 'A woman emptying a sack of fertiliser between rows of young crops in a field trial', cap: 'Applying fertiliser in a field trial' },
]
const ALERTS = [['Soil moisture low (18.5%). Irrigate or mulch if water is available.', 'Sorghum below 20% · Groundnut below 25%'], ['High temperature (38.4C). Water early or late in the day and shade seedlings if you can.', 'Sorghum above 38 °C · Groundnut above 36 °C'], ['Nutrient index low (33.0). Ask your cooperative about compost or manure.', 'Sorghum index below 30 · Groundnut below 35']]

export default function Landing() {
  const [scrolled, setScrolled] = useState(false)
  const [phoneRef, phoneShown] = useReveal(0.3)

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <div className="scroll-smooth bg-ground text-ink">
      <header className={`sticky top-0 z-40 border-b border-line bg-ground/90 backdrop-blur ${scrolled ? 'shadow-md' : ''}`}>
        <div className={`hdr mx-auto flex max-w-7xl items-center justify-between px-6 lg:px-10 ${scrolled ? 'h-14' : 'h-20'}`}>
          <a href="#top" className="flex items-center gap-2 font-display text-xl font-semibold" aria-label="KilimoSmart home"><BrandMark />KilimoSmart</a>
          <nav aria-label="Page" className="flex items-center gap-7 text-base font-semibold">
            {[['#places', 'Juba and Bor'], ['#field', 'In the field'], ['#why', 'Why SMS'], ['#how', 'How it works'], ['#approach', 'Our approach']].map(([h, l]) => <a key={h} href={h} className="hidden hover:underline md:inline">{l}</a>)}
            <Link to="/login" className="btn-primary">Sign in</Link>
          </nav>
        </div>
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
      </header>

      <main id="top">
        <section className="relative isolate overflow-hidden bg-night text-white" style={{ height: 'min(calc(100svh - 5.5rem), 54rem)', minHeight: '34rem' }}>
          <img src="/images/hero.jpg" alt="A woman standing in a field in South Sudan while others work the land behind her" className="kenburns absolute inset-0 -z-20 h-full w-full object-cover object-[50%_60%] md:object-[0%_60%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night/90 via-night/55 to-night/15 md:bg-gradient-to-r md:from-night/90 md:via-night/50 md:to-transparent" />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-night/60 to-transparent" />
          <div className="mx-auto flex h-full max-w-7xl items-end px-6 pb-12 lg:px-10 lg:pb-20">
            <div className="max-w-[34rem]">
              <p className="rise inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/15 px-4 py-1.5 text-base font-semibold backdrop-blur"><span className="h-2.5 w-2.5 rounded-full bg-[#3DD16F]" />Juba · Bor · South Sudan</p>
              <h1 className="rise mt-5 font-display text-[clamp(2.25rem,4.2vw,3.75rem)] font-extrabold leading-[1.05] tracking-tight text-white" style={{ '--d': '.15s' }}>Better farm decisions. <em className="font-bold italic text-[#F4B676]">One message</em> at a time.</h1>
              <p className="rise mt-5 max-w-lg text-lg leading-relaxed text-white/90 lg:text-xl" style={{ '--d': '.3s' }}>Soil alerts by SMS for smallholder sorghum and groundnut farmers along the Nile, and one place for cooperatives to show buyers their combined harvest.</p>
              <div className="rise mt-7 flex flex-wrap items-center gap-6" style={{ '--d': '.45s' }}>
                <Link to="/login" className="btn-primary px-7 py-3 text-lg">Sign in</Link>
                <a href="#problem" className="text-lg font-semibold text-white underline underline-offset-4">See how it works</a>
              </div>
            </div>
          </div>
          <div ref={phoneRef} className="float absolute bottom-10 right-[5%] z-10 hidden w-64 rounded-[1.7rem] border-2 border-[#0f1027] bg-[#24243c] p-3 shadow-2xl md:block lg:right-[8%]" role="img" aria-label="A basic phone receiving a KilimoSmart soil moisture alert">
            <div className="rounded-lg border-4 border-[#111229] bg-[#c3cfa0] p-3 font-mono text-xs leading-relaxed text-[#15221e]"><div className="mb-2 flex justify-between font-bold"><span>SMS</span><span>10:42</span></div><p className="min-h-[7.5rem]"><Typed text={SMS} start={phoneShown} /></p></div>
          </div>
        </section>

        <section aria-label="Sorghum in South Sudan" className="relative z-10 -mt-1 bg-night text-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 py-14 lg:px-10 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map(([n, suf, d, l], i) => (
              <Reveal key={l} delay={i * 100}><p className="font-display text-5xl font-bold text-[#E6B94A] lg:text-6xl"><Count to={n} decimals={d} suffix={suf} /></p><p className="mt-2 text-lg text-white/90">{l} <sup><a href="#sources" className="underline">[1]</a></sup></p></Reveal>
            ))}
          </div>
        </section>

        <Section id="problem">
          <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_.85fr] lg:gap-16">
            <Reveal><Kicker>The problem</Kicker><H2>Farming blind, selling alone</H2>
              <ul className="mt-8 space-y-6">{CHALLENGES.map(([t, b]) => <li key={t} className="flex gap-4"><span className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-terracotta" /><div><h3 className="text-xl font-semibold">{t}</h3><p className="mt-1 text-lg leading-relaxed text-muted">{b}</p></div></li>)}</ul>
              <p className="mt-6 text-base text-muted">Based on FAO’s 2023 South Sudan assessment <sup><a href="#sources" className="underline">[1]</a></sup> and the project’s Chapter 1 literature review.</p></Reveal>
            <Reveal delay={150}><figure className="relative"><img src="/images/field-crops.jpg" alt={PHOTOS[2].alt} loading="lazy" className="aspect-[4/5] max-h-[34rem] w-full rounded-2xl object-cover object-[50%_30%] shadow-xl" /><figcaption className="absolute bottom-4 left-4 rounded-full bg-white/95 px-4 py-2 text-base font-semibold">Tending the crop by hand</figcaption></figure></Reveal>
          </div>
        </Section>

        <Section id="places" className="bg-surface">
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

        <Section id="why">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal><Kicker>Why SMS</Kicker><H2>Most people can receive a text. Few can use an app.</H2>
              <p className="mt-5 text-lg leading-relaxed text-muted lg:text-xl">At the end of 2025 South Sudan had about 5.89 million mobile connections but only 1.61 million internet users <sup><a href="#sources" className="underline">[2]</a></sup>. An app that needs a smartphone and mobile data leaves most farmers out. A short SMS reaches a basic phone with no data at all.</p>
              <div className="mt-8 space-y-6" role="img" aria-label="Bars: 48.1 percent of the population has a mobile connection, 13.2 percent use the internet"><Bar label="Mobile connections" value={48.1} color="bg-river" /><Bar label="Internet users" value={13.2} color="bg-terracotta" /></div></Reveal>
            <Reveal delay={150}>
              <Photo src="/images/market.jpg" alt="Farmers and a cooperative in South Sudan" className="rounded-2xl border border-line bg-[#F6E9CF] p-6"><PoolScene /></Photo>
              <p className="mt-3 text-center text-sm text-muted">Many small harvests become one offer buyers can find.</p>
            </Reveal>
          </div>
        </Section>

        <Section id="how" className="bg-night text-white">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal><Kicker light>How it works</Kicker><H2 light>From a field reading to a farmer’s phone</H2>
              <ol className="mt-8 space-y-5">{STEPS.map(([t, b], i) => <li key={t} className="flex gap-4"><span className="w-9 shrink-0 font-display text-3xl font-bold leading-none text-[#E6B94A]">{i + 1}</span><div><h3 className="text-xl font-semibold text-white">{t}</h3><p className="text-lg text-white/90">{b}</p></div></li>)}</ol></Reveal>
            <Reveal delay={150}><div className="rounded-2xl border border-white/20 bg-white/5 p-5"><MoistureChart /></div></Reveal>
          </div>
        </Section>

        <Section id="field">
          <Reveal><Kicker>In the field</Kicker><H2>The people this is built for</H2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted lg:text-xl">Smallholders who farm by hand and with oxen, on small plots, far from advice and buyers.</p></Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[[0, '35% 50%'], [1, '50% 35%'], [3, '50% 55%']].map(([idx, pos], i) => {
              const p = PHOTOS[idx]
              return (
                <Reveal key={p.src} delay={i * 120}>
                  <figure className="group relative h-72 overflow-hidden rounded-2xl border border-line bg-line lg:h-80">
                    <img src={p.src} alt={p.alt} loading="lazy" style={{ objectPosition: pos }} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5 pt-14 text-lg font-semibold text-white">{p.cap}{p.credit && <span className="mt-1 block text-base font-normal text-white/90">Photo: {p.credit}</span>}</figcaption>
                  </figure>
                </Reveal>
              )
            })}
          </div>
          <p className="mt-6 text-base text-muted">Photographs are credited where the source is known. Full credits are in docs/photo-credits.md in the project repository.</p>
        </Section>

        <Section className="bg-surface">
          <Reveal><Kicker>What a farmer receives</Kicker><H2>Plain words. Under 160 characters.</H2></Reveal>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {ALERTS.map(([m, r], i) => (
              <Reveal key={m} delay={i * 120}><figure className="h-full rounded-2xl border-2 border-[#111229] bg-[#c3cfa0] p-5 font-mono text-base leading-relaxed text-[#15221e] transition-transform duration-300 hover:-translate-y-1"><blockquote>KILIMOSMART: {m} Reply not required.</blockquote><figcaption className="mt-4 border-t border-[#15221e]/30 pt-3 font-sans text-sm font-semibold">Sent when: {r}</figcaption></figure></Reveal>
            ))}
          </div>
          <p className="mt-6 max-w-2xl text-base text-muted">Limits are starting values from extension guidance. Operators can change them, and they are not certified.</p>
        </Section>

        <Section id="approach">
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

        <section className="bg-terracotta text-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-14 lg:px-10"><h2 className="font-display text-3xl font-bold text-white sm:text-4xl">See the prototype for yourself.</h2><Link to="/login" className="rounded-md bg-white px-8 py-4 text-lg font-semibold text-terracotta hover:bg-ground">Sign in</Link></div></section>

        <section id="sources" className="mx-auto max-w-7xl px-6 py-14 lg:px-10">
          <h2 className="font-display text-2xl font-semibold">Sources</h2>
          <ol className="mt-4 space-y-2 text-base text-muted"><li>[1] Food and Agriculture Organization of the United Nations. (2023). <i>South Sudan: Hand-in-Hand Investment Forum 2023.</i> fao.org/hand-in-hand</li><li>[2] DataReportal. (2026). <i>Digital 2026: South Sudan.</i> datareportal.com/reports/digital-2026-south-sudan</li></ol>
          <p className="mt-4 text-base text-muted">Drawn scenes on this page are illustrations; photographs are credited in the field section. Place names are shown only to place the pilot.</p>
        </section>
      </main>

      <footer className="bg-night text-white">
        <div className="flex h-1.5" aria-hidden="true">{FLAG.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-10 text-base lg:px-10 text-white/85">
          <p>KilimoSmart · SWE 4900A capstone · USIU-Africa · Fall 2026 · Madut Chan · “Kilimo” means farming in Swahili</p>
          <Link to="/login" className="font-semibold text-white underline">Sign in</Link>
        </div>
      </footer>
    </div>
  )
}
