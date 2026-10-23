import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import Icon from './Icon'

const GROUP_ORDER = ['Pages', 'Farmers', 'Field nodes', 'Listings']

/** Ctrl/Cmd+K: jump to any page, farmer, field node or listing without touching the menu. */
export default function CommandPalette({ nav, staff, onClose }) {
  const go = useNavigate()
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const [records, setRecords] = useState([])
  const [loaded, setLoaded] = useState(!staff)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const opener = useRef(document.activeElement)

  useEffect(() => {
    inputRef.current?.focus()
    document.body.style.overflow = 'hidden'
    const back = opener.current
    return () => { document.body.style.overflow = ''; back?.focus?.() }
  }, [])

  useEffect(() => {
    if (!staff) return
    let alive = true
    Promise.all([api.farmers({ limit: 200 }), api.nodes(), api.listings({})])
      .then(([f, n, l]) => {
        if (!alive) return
        setRecords([
          ...f.map((x) => ({ group: 'Farmers', id: `f${x.farmer_id}`, label: x.full_name, sub: `${x.phone_number} · ${x.county_name}`, to: `/app/farmers?farmer=${x.farmer_id}` })),
          ...n.map((x) => ({ group: 'Field nodes', id: `n${x.node_id}`, label: `${x.crop_name}, ${x.farmer_name}`, sub: x.device_uid, to: `/app/nodes?node=${x.node_id}` })),
          ...l.map((x) => ({ group: 'Listings', id: `l${x.listing_id}`, label: `${x.crop_name}, ${x.volume_kg} kg at ${x.asking_price_ssp_per_kg} SSP`, sub: x.cooperative_name, to: '/app/listings' })),
        ])
        setLoaded(true)
      })
      .catch(() => alive && setLoaded(true))
    return () => { alive = false }
  }, [staff])

  const pages = useMemo(() => nav.flatMap((g) => g.items).map((i) => ({ group: 'Pages', id: `p${i.to}`, label: i.label, sub: '', to: i.to, icon: i.icon })), [nav])
  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return pages
    const hit = (r) => `${r.label} ${r.sub}`.toLowerCase().includes(term)
    const all = [...pages, ...records].filter(hit)
    return GROUP_ORDER.flatMap((g) => all.filter((r) => r.group === g).slice(0, g === 'Pages' ? 8 : 6))
  }, [q, pages, records])

  useEffect(() => setCursor(0), [q])
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [cursor, results])

  const choose = (r) => { if (r) { onClose(); go(r.to) } }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(results.length - 1, c + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[cursor]) }
    else if (e.key === 'Tab') e.preventDefault()
  }

  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]" onKeyDown={onKey}>
      <div className="drawer-scrim absolute inset-0 bg-night/55" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Search and jump" className="drawer-panel relative w-full max-w-xl overflow-hidden rounded-2xl bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-5">
          <Icon name="search" className="h-5 w-5 text-muted" />
          <input
            ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
            aria-activedescendant={results[cursor] ? `opt-${results[cursor].id}` : undefined}
            aria-label="Search pages, farmers, nodes and listings"
            placeholder={staff ? 'Search a farmer, node, listing or page' : 'Jump to a page'}
            className="h-14 w-full border-0 bg-transparent text-base outline-none focus:ring-0"
            autoComplete="off"
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-xs text-muted sm:block">Esc</kbd>
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
          {results.map((r, i) => {
            const head = r.group !== lastGroup ? (lastGroup = r.group) : null
            return (
              <li key={r.id} role="presentation">
                {head && <p className="px-3 pb-1 pt-3 text-xs font-semibold text-muted" role="presentation">{head}</p>}
                <div id={`opt-${r.id}`} role="option" aria-selected={i === cursor} onMouseMove={() => setCursor(i)} onClick={() => choose(r)}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${i === cursor ? 'bg-river-soft' : ''}`}>
                  {r.icon && <Icon name={r.icon} className="h-[18px] w-[18px] text-river" />}
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.label}</span>{r.sub && <span className="block truncate text-sm text-muted">{r.sub}</span>}</span>
                  {i === cursor && <span className="text-xs text-muted">Enter to open</span>}
                </div>
              </li>
            )
          })}
          {results.length === 0 && <li role="presentation" className="px-3 py-8 text-center text-muted">{loaded ? `Nothing matches “${q}”.` : 'Searching…'}</li>}
        </ul>
        <p className="border-t border-line px-5 py-2.5 text-xs text-muted">Use the up and down arrows to move, Enter to open.{staff && !loaded ? ' Loading farmers and nodes…' : ''}</p>
      </div>
    </div>
  )
}
