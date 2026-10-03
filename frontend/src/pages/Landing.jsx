import { useState } from 'react'
import { Link } from 'react-router-dom'

const SMS = 'KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.'
const GOLD = '#E6B94A'

function BrandMark() {
  return (
    <svg viewBox="0 0 34 34" aria-hidden="true" className="h-7 w-7 fill-none stroke-current" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 29V12M17 19c-6 0-10-3.5-10-9 6 0 10 3.5 10 9ZM17 14c5 0 9-3 9-8-5 0-9 3-9 8Z" /><path d="M7 27c6-2 14-2 20 0" />
    </svg>
  )
}

/** Shows a real photo if the file exists in /public/images, otherwise the illustration. */
function Photo({ src, alt, className = '', children }) {
  const [ok, setOk] = useState(true)
  return (
    <div className={`overflow-hidden ${className}`}>
      {ok ? <img src={src} alt={alt} onError={() => setOk(false)} className="h-full w-full object-cover" /> : children}
    </div>
  )
}

/** Illustrated dawn over the Nile floodplain: acacia, tukul, sorghum rows. Not a photograph. */
function Landscape() {
  const stalks = Array.from({ length: 22 }, (_, i) => 20 + i * 27)
  return (
    <svg viewBox="0 0 600 420" role="img" aria-label="Illustration of a sorghum field at dawn with an acacia tree, a round thatched hut and the Nile in the distance" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F2C98B" /><stop offset="0.65" stopColor="#F8E7C6" /><stop offset="1" stopColor="#F3F6F5" /></linearGradient></defs>
      <rect width="600" height="420" fill="url(#sky)" />
      <circle cx="440" cy="190" r="46" fill="#E9A25A" opacity="0.85" />
      <path d="M0 250 C120 235 230 262 340 248 S520 236 600 250 V420 H0Z" fill="#B8A66A" />
      <path d="M0 262 C140 250 250 272 360 262 S530 252 600 264" fill="none" stroke="#2F8FA8" strokeWidth="9" strokeLinecap="round" opacity="0.75" />
      <g fill="#3D2B1F"><rect x="108" y="196" width="7" height="70" /><ellipse cx="112" cy="190" rx="52" ry="15" fill="#4D6B3A" /><ellipse cx="96" cy="196" rx="30" ry="9" fill="#5C7C45" /></g>
      <g><rect x="250" y="226" width="46" height="34" fill="#C28A55" /><path d="M243 228 L273 196 L303 228Z" fill="#8B5A2B" /><rect x="266" y="238" width="13" height="22" fill="#5B3A1E" /></g>
      <path d="M0 300 H600 V420 H0Z" fill="#7C6B3C" />
      {[310, 340, 372].map((y, r) => <path key={y} d={`M0 ${y} H600`} stroke="#5E4F2B" strokeWidth="1" opacity="0.6" />)}
      {[0, 1, 2].map((r) => stalks.map((x, i) => {
        const bx = x + (r % 2) * 13, by = 330 + r * 38, h = 70 + r * 14
        return (
          <g key={`${r}-${i}`} stroke="#4D6B3A" strokeWidth={2 + r * 0.6} fill="none" strokeLinecap="round">
            <path d={`M${bx} ${by} V${by - h}`} /><path d={`M${bx} ${by - h * 0.45} q-14 -8 -22 -2 M${bx} ${by - h * 0.6} q14 -8 22 -2`} />
            <ellipse cx={bx} cy={by - h - 6} rx={5 + r} ry={10 + r * 2} fill="#8B3A1F" stroke="none" />
          </g>
        )
      }))}
    </svg>
  )
}

function SorghumIcon() {
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label="Illustration of a sorghum plant" className="h-full w-full">
      <g fill="none" stroke="#4D6B3A" strokeWidth="3" strokeLinecap="round"><path d="M60 140 V45" /><path d="M60 110 q-28 -8 -42 6 M60 88 q28 -10 44 2 M60 70 q-22 -8 -34 0" /></g>
      <ellipse cx="60" cy="30" rx="13" ry="26" fill="#8B3A1F" />
      {[[56, 14], [64, 20], [55, 28], [65, 34], [60, 42]].map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="3" fill="#C26A3E" />)}
    </svg>
  )
}

function GroundnutIcon() {
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label="Illustration of a groundnut plant with pods under the soil" className="h-full w-full">
      <path d="M0 100 H120 V150 H0Z" fill="#A8794A" opacity="0.5" />
      <g fill="#5C7C45">{[[38, 70, -25], [60, 56, 0], [82, 70, 25], [48, 84, -12], [72, 84, 12]].map(([x, y, a]) => <ellipse key={x + y} cx={x} cy={y} rx="12" ry="7" transform={`rotate(${a} ${x} ${y})`} />)}</g>
      <path d="M60 100 V74" stroke="#4D6B3A" strokeWidth="3" />
      {[[40, 118], [66, 124], [86, 114]].map(([x, y]) => <g key={x}><ellipse cx={x} cy={y} rx="14" ry="8" fill="#D9B77A" stroke="#8B5A2B" strokeWidth="2" /><path d={`M${x} ${y - 8} V${y + 8}`} stroke="#8B5A2B" strokeWidth="1.5" /></g>)}
    </svg>
  )
}

/** Schematic only: Bor lies north of Juba on the Nile. Not to scale, no borders drawn. */
function NileSchematic() {
  return (
    <svg viewBox="0 0 360 300" role="img" aria-label="Schematic diagram: Bor in Jonglei lies north of Juba in Central Equatoria, both on the Nile" className="w-full">
      <path d="M180 10 C130 60 230 100 170 150 S120 230 190 290" fill="none" stroke="#2F8FA8" strokeWidth="14" strokeLinecap="round" opacity="0.7" />
      {[[168, 78, 'Bor', 'Jonglei'], [178, 228, 'Juba', 'Central Equatoria']].map(([x, y, n, s]) => (
        <g key={n}><circle cx={x} cy={y} r="9" fill="#8B3A1F" stroke="#fff" strokeWidth="3" />
          <text x={x + 20} y={y - 2} fontSize="18" fontWeight="700" fill="#1A1B3A">{n}</text>
          <text x={x + 20} y={y + 17} fontSize="14" fill="#4A5568">{s}</text></g>
      ))}
      <text x="280" y="152" fontSize="14" fill="#0B5F77" fontWeight="600">The Nile</text>
      <text x="8" y="292" fontSize="12" fill="#4A5568">Schematic, not to scale.</text>
    </svg>
  )
}

const Section = ({ id, className = '', children }) => (
  <section id={id} className={className}><div className="mx-auto max-w-6xl px-6 py-20">{children}</div></section>
)
const H2 = ({ children, light }) => <h2 className={`max-w-3xl font-display text-4xl font-semibold leading-tight sm:text-5xl ${light ? 'text-white' : ''}`}>{children}</h2>

const FACTS = [
  ['76%', 'of the national staple food supply comes from sorghum', '1'],
  ['80%', 'of households grow sorghum', '1'],
  ['0.98 t/ha', 'national sorghum yield in 2022, mostly rain-fed', '1'],
  ['2 acres', 'or less of sorghum on most households’ plots', '1'],
]
const CHALLENGES = [
  ['Stress shows too late', 'Farmers usually notice drought or heat stress when plants already wilt. By then it is hard to irrigate, mulch or change practice.'],
  ['Advice does not reach every farm', 'Extension staff cannot visit every plot, and insecurity, poor roads and few staff limit even basic crop assessment coverage.'],
  ['Small harvests sell alone', 'Limited storage and processing, high post-harvest losses and poor roads leave individual farmers with little to bargain with.'],
]
const STEPS = [
  ['A simulator sends field readings', 'Soil moisture, temperature and an agronomic index arrive through one validated API.'],
  ['Rules compare each reading with crop limits', 'The same reading always gives the same result, so an operator can explain every alert.'],
  ['The farmer gets a short text', 'Sent by SMS to a basic phone. Every message is logged for the cooperative.'],
  ['The cooperative shows buyers its harvest', 'Operators post listings. Buyers filter available volume by county and crop.'],
]
const AUDIENCE = [
  ['Farmers', 'Receive a short SMS when their field needs attention. No smartphone, no app, no login.'],
  ['Cooperative operators', 'Register farmers and field nodes, set alert rules, read the SMS log and post pooled listings.'],
  ['Wholesale buyers', 'See combined available volume by county and crop, priced in South Sudanese pounds. Farmers’ phone numbers stay private.'],
]
const ALERTS = [
  ['Soil moisture low (18.5%). Irrigate or mulch if water is available.', 'Sorghum: below 20%. Groundnut: below 25%.'],
  ['High temperature (38.4C). Water early or late in the day and shade seedlings if you can.', 'Sorghum: above 38 °C. Groundnut: above 36 °C.'],
  ['Nutrient index low (33.0). Ask your cooperative about compost or manure.', 'Sorghum: index below 30. Groundnut: below 35.'],
]

export default function Landing() {
  return (
    <div className="scroll-smooth bg-ground text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-ground/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a href="#top" className="flex items-center gap-2 font-display text-xl font-semibold" aria-label="KilimoSmart home"><BrandMark />KilimoSmart</a>
          <nav aria-label="Page" className="flex items-center gap-6 text-sm font-semibold">
            <a href="#why" className="hidden hover:underline md:inline">Why SMS</a>
            <a href="#how" className="hidden hover:underline md:inline">How it works</a>
            <a href="#pilot" className="hidden hover:underline md:inline">The pilot</a>
            <a href="#approach" className="hidden hover:underline md:inline">Our approach</a>
            <Link to="/login" className="btn-primary">Sign in</Link>
          </nav>
        </div>
      </header>

      <main id="top">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-16 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
          <div>
            <p className="text-sm font-semibold text-terracotta">Juba · Bor · South Sudan</p>
            <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Better farm decisions. <em className="text-terracotta">One message</em> at a time.</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">Soil alerts by SMS for smallholder sorghum and groundnut farmers, and one place for cooperatives to show buyers their combined harvest.</p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link to="/login" className="btn-primary px-6 py-3 text-base">Sign in</Link>
              <a href="#why" className="text-base font-semibold underline underline-offset-4">Why SMS, not an app</a>
            </div>
          </div>
          <div className="relative">
            <Photo src="/images/hero.jpg" alt="Farmland in South Sudan" className="aspect-[3/2] rounded-md border border-line shadow-lg"><Landscape /></Photo>
            <div className="absolute -bottom-8 left-4 w-64 rounded-[1.6rem] border-2 border-[#0f1027] bg-[#24243c] p-3 shadow-xl sm:left-8" role="img" aria-label="A basic phone showing a KilimoSmart soil moisture alert">
              <div className="rounded-md border-4 border-[#111229] bg-[#c3cfa0] p-3 font-mono text-xs leading-relaxed text-[#15221e]">
                <div className="mb-2 flex justify-between font-bold"><span>SMS</span><span>10:42</span></div><p>{SMS}</p>
              </div>
            </div>
            <p className="mt-14 text-sm text-muted sm:ml-80 sm:mt-4">Illustration. The message is the system’s real sorghum moisture template.</p>
          </div>
        </section>

        <section aria-label="Sorghum in South Sudan" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-12">
            <dl className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {FACTS.map(([n, l, s]) => (
                <div key={l}><dt className="font-display text-4xl font-semibold text-terracotta">{n}</dt><dd className="mt-2 text-base text-muted">{l} <sup><a href="#sources" className="underline">[{s}]</a></sup></dd></div>
              ))}
            </dl>
          </div>
        </section>

        <Section id="why">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <H2>Most people can receive a text. Few can use an app.</H2>
              <p className="mt-5 text-lg leading-relaxed text-muted">At the end of 2025 South Sudan had about 5.89 million mobile connections but only 1.61 million internet users <sup><a href="#sources" className="underline">[2]</a></sup>. A service that needs a smartphone and mobile data leaves most farmers out. A short SMS reaches a basic phone with no data at all.</p>
              <div className="mt-8 space-y-5" role="img" aria-label="Bar chart: 48.1 percent of the population has a mobile connection, 13.2 percent use the internet">
                {[['Mobile connections', 48.1, 'bg-river'], ['Internet users', 13.2, 'bg-terracotta']].map(([l, v, c]) => (
                  <div key={l}><div className="flex justify-between text-sm font-semibold"><span>{l}</span><span>{v}% of the population</span></div>
                    <div className="mt-1 h-4 rounded bg-line"><div className={`h-4 rounded ${c}`} style={{ width: `${v}%` }} /></div></div>
                ))}
              </div>
            </div>
            <Photo src="/images/market.jpg" alt="Cooperative members and a local market" className="aspect-[7/4] rounded-md border border-line bg-[#F6E9CF]">
              <div className="flex h-full items-end justify-center gap-6 p-6"><div className="h-full w-24"><SorghumIcon /></div><div className="h-full w-24"><GroundnutIcon /></div><div className="h-full w-24"><SorghumIcon /></div></div>
            </Photo>
          </div>
        </Section>

        <Section className="bg-surface">
          <H2>Three problems on the ground</H2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {CHALLENGES.map(([t, b]) => (<div key={t} className="rounded-md border border-line bg-ground p-6"><h3 className="text-xl font-semibold">{t}</h3><p className="mt-3 text-base leading-relaxed text-muted">{b}</p></div>))}
          </div>
          <p className="mt-6 text-sm text-muted">Based on FAO’s 2023 South Sudan assessment <sup><a href="#sources" className="underline">[1]</a></sup> and the project’s Chapter 1 literature review.</p>
        </Section>

        <Section id="how" className="bg-night text-white">
          <H2 light>From a field reading to a farmer’s phone</H2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, b], i) => (<li key={t} className="rounded-md border border-white/25 p-6"><p className="font-display text-3xl font-semibold" style={{ color: GOLD }}>{i + 1}</p><h3 className="mt-3 text-lg font-semibold text-white">{t}</h3><p className="mt-2 text-base leading-relaxed text-white/85">{b}</p></li>))}
          </ol>
        </Section>

        <Section>
          <H2>Built for three kinds of people</H2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {AUDIENCE.map(([t, b]) => (<div key={t} className="panel border-t-4 border-t-terracotta p-6"><h3 className="text-xl font-semibold">{t}</h3><p className="mt-3 text-base leading-relaxed text-muted">{b}</p></div>))}
          </div>
        </Section>

        <Section id="pilot" className="bg-surface">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <H2>The pilot: Juba and Bor, sorghum and groundnut</H2>
              <p className="mt-5 text-lg leading-relaxed text-muted">Two counties on the Nile, one cooperative in each. Sorghum is the national staple. Groundnut is the second crop so the rules can show different limits for different crops.</p>
              <div className="mt-6 max-w-sm"><NileSchematic /></div>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              {[['Sorghum', <SorghumIcon />], ['Groundnut', <GroundnutIcon />]].map(([n, icon]) => (
                <div key={n} className="rounded-md border border-line bg-ground p-5"><div className="mx-auto h-32 w-24">{icon}</div><h3 className="mt-3 text-center text-xl font-semibold">{n}</h3></div>
              ))}
              <p className="text-sm text-muted sm:col-span-2">Alert limits are starting values from extension guidance. Operators can change them, and they are not certified.</p>
            </div>
          </div>
        </Section>

        <Section>
          <H2>What a farmer actually receives</H2>
          <p className="mt-4 max-w-2xl text-lg text-muted">Plain English, under 160 characters, no reply needed. A Juba Arabic version is planned and will be checked by a fluent speaker before use.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {ALERTS.map(([msg, rule]) => (
              <figure key={msg} className="rounded-md border-2 border-[#111229] bg-[#c3cfa0] p-5 font-mono text-sm leading-relaxed text-[#15221e]">
                <blockquote>KILIMOSMART: {msg} Reply not required.</blockquote>
                <figcaption className="mt-4 border-t border-[#15221e]/30 pt-3 font-sans text-sm font-semibold">Sent when: {rule}</figcaption>
              </figure>
            ))}
          </div>
        </Section>

        <Section id="approach" className="bg-surface">
          <H2>Simulated data. <em className="text-terracotta">Real constraints.</em></H2>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">This prototype is not a deployed sensor network. It proves the logic, the workflow and the data design first, and says so plainly. Results are software verification, not a field trial.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="rounded-md border border-line bg-ground p-6"><h3 className="text-lg font-semibold">Simulated</h3><ul className="mt-3 list-disc space-y-1 pl-5 text-base text-muted"><li>Sensor readings</li><li>Farmer records</li><li>SMS delivery (sandbox or log file)</li></ul></div>
            <div className="rounded-md border border-line bg-ground p-6"><h3 className="text-lg font-semibold">Real</h3><ul className="mt-3 list-disc space-y-1 pl-5 text-base text-muted"><li>A design for basic phones and weak connectivity</li><li>Rule logic with starting thresholds from extension guidance</li><li>Operator workflows and cooperative marketing</li></ul></div>
          </div>
        </Section>

        <Section>
          <H2>Where it fits</H2>
          <ul className="mt-8 grid gap-4 text-base sm:grid-cols-2">
            {[['SDG 2: Zero Hunger', 'Earlier warning of avoidable crop stress for small-scale producers.'], ['SDG 8: Decent Work and Economic Growth', 'Pooled, visible supply gives cooperatives a stronger position.'], ['SDG 9: Industry, Innovation and Infrastructure', 'Software designed for basic phones and weak networks.'], ['African Union Agenda 2063, Aspiration 1', 'Inclusive growth through agriculture and digital systems.']].map(([t, b]) => (
              <li key={t} className="panel p-5"><p className="font-semibold">{t}</p><p className="mt-1 text-muted">{b}</p></li>
            ))}
          </ul>
          <p className="mt-6 text-base text-muted">It also complements South Sudan’s Comprehensive Agriculture Master Plan and National Development Strategy <sup><a href="#sources" className="underline">[1]</a></sup>.</p>
        </Section>

        <Section id="sources" className="bg-ground">
          <h2 className="font-display text-2xl font-semibold">Sources</h2>
          <ol className="mt-4 space-y-2 text-sm text-muted">
            <li>[1] Food and Agriculture Organization of the United Nations. (2023). <i>South Sudan: Hand-in-Hand Investment Forum 2023.</i> fao.org/hand-in-hand</li>
            <li>[2] DataReportal. (2026). <i>Digital 2026: South Sudan.</i> datareportal.com/reports/digital-2026-south-sudan</li>
          </ol>
        </Section>
      </main>

      <footer className="bg-night py-10 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-sm text-white/85">
          <p>KilimoSmart · SWE 4900A capstone · USIU-Africa · Fall 2026 · Madut Chan</p>
          <Link to="/login" className="font-semibold text-white underline">Sign in</Link>
        </div>
      </footer>
    </div>
  )
}