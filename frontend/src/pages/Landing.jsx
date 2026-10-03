import { Link } from 'react-router-dom'

const SMS = 'KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.'

function BrandMark() {
  return (
    <svg viewBox="0 0 34 34" aria-hidden="true" className="h-7 w-7 fill-none stroke-current" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 29V12M17 19c-6 0-10-3.5-10-9 6 0 10 3.5 10 9ZM17 14c5 0 9-3 9-8-5 0-9 3-9 8Z" />
      <path d="M7 27c6-2 14-2 20 0" />
    </svg>
  )
}

const STEPS = [
  ['A simulator sends field readings', 'Soil moisture, temperature and an agronomic index arrive from simulated field nodes, through one validated API.'],
  ['Rules compare each reading with crop limits', 'For example, sorghum below 20% soil moisture. The same reading always gives the same result.'],
  ['The farmer gets a short text', 'Every alert is sent by SMS to a basic phone, and every message is logged for the cooperative.'],
  ['Cooperatives show buyers their combined harvest', 'Operators post listings. Buyers filter available volume by county and crop.'],
]

export default function Landing() {
  return (
    <div className="bg-ground text-ink">
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-6">
        <a href="#top" className="flex items-center gap-2 font-display text-xl font-semibold" aria-label="KilimoSmart home"><BrandMark />KilimoSmart</a>
        <nav aria-label="Page" className="flex items-center gap-6 text-sm font-semibold">
          <a href="#how" className="hidden hover:underline sm:inline">How it works</a>
          <a href="#approach" className="hidden hover:underline sm:inline">Our approach</a>
          <Link to="/login" className="btn-primary">Sign in</Link>
        </nav>
      </header>

      <main id="top">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-10 lg:grid-cols-2 lg:pt-16">
          <div>
            <p className="text-sm font-semibold text-terracotta">South Sudan · SMS-first agriculture</p>
            <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Better farm decisions. <em className="text-terracotta">One message</em> at a time.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
              Soil alerts by SMS for smallholder farmers, and one place for cooperatives to show buyers their combined harvest. Built for Juba and Bor.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link to="/login" className="btn-primary px-6 py-3 text-base">Sign in</Link>
              <a href="#how" className="text-base font-semibold underline underline-offset-4">See how it works</a>
            </div>
            <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-line pt-6 text-sm">
              {[['2', 'pilot counties'], ['0', 'smartphones needed by farmers'], ['160', 'characters per alert, tested']].map(([n, l]) => (
                <div key={l}><dt className="font-display text-3xl font-semibold text-terracotta">{n}</dt><dd className="mt-1 text-muted">{l}</dd></div>
              ))}
            </dl>
          </div>

          <figure className="mx-auto w-full max-w-sm">
            <div className="rounded-[2rem] border-2 border-[#0f1027] bg-[#24243c] p-4 shadow-xl" role="img" aria-label="A basic phone showing a KilimoSmart soil moisture alert">
              <div className="rounded-lg border-4 border-[#111229] bg-[#c3cfa0] p-4 font-mono text-sm leading-relaxed text-[#15221e]">
                <div className="mb-3 flex justify-between text-xs font-bold"><span>SMS</span><span>10:42</span></div>
                <p>{SMS}</p>
              </div>
              <div className="mx-auto mt-4 h-3 w-16 rounded-full bg-[#34364e]" />
            </div>
            <figcaption className="mt-3 text-center text-sm text-muted">A simulated alert. The wording is the system's real sorghum moisture template.</figcaption>
          </figure>
        </section>

        <section id="how" className="bg-night py-20 text-white">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="max-w-2xl font-display text-4xl font-semibold leading-tight text-white">From a field reading to a farmer's phone</h2>
            <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="rounded-md border border-white/25 p-6">
                  <p className="font-display text-3xl font-semibold text-[#E6B94A]">{i + 1}</p>
                  <h3 className="mt-3 text-lg font-semibold text-white">{title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-white/85">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="approach" className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="font-display text-4xl font-semibold leading-tight sm:text-5xl">Simulated data. <em className="text-terracotta">Real constraints.</em></h2>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">
            This prototype is not a deployed sensor network. It proves the logic, the workflow and the data design first, and it says so plainly. Results are software verification, not a field trial.
          </p>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="panel p-6">
              <h3 className="text-lg font-semibold">Simulated</h3>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-base text-muted">
                <li>Sensor readings</li><li>Farmer records</li><li>SMS delivery (sandbox or log file)</li>
              </ul>
            </div>
            <div className="panel p-6">
              <h3 className="text-lg font-semibold">Real</h3>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-base text-muted">
                <li>A design for basic phones and weak connectivity</li>
                <li>Rule logic, with starting thresholds taken from extension guidance</li>
                <li>Operator workflows and cooperative marketing</li>
              </ul>
            </div>
          </div>
        </section>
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
