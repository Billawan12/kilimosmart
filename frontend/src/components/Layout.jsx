import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import CommandPalette from './CommandPalette'
import Icon from './Icon'
import Assistant from './Assistant'
import OfflineBanner from './OfflineBanner'
import Preferences from './Preferences'
import { useLang } from '../i18n'
import { applyTheme, getTheme } from '../theme'

const OPERATOR_NAV = [
  { group: 'Fields', items: [
    { to: '/app', label: 'Overview', icon: 'overview', end: true },
    { to: '/app/pulse', label: 'Pulse', icon: 'pulse', badge: 'pulse' },
    { to: '/app/farmers', label: 'Farmers', icon: 'farmers' },
    { to: '/app/nodes', label: 'Field nodes', icon: 'nodes' },
    { to: '/app/field', label: 'Field reports', icon: 'soil' },
    { to: '/app/calls', label: 'Call list', icon: 'phone' },
    { to: '/app/rules', label: 'Alert rules', icon: 'rules' },
  ] },
  { group: 'Market and messages', items: [
    { to: '/app/listings', label: 'Listings', icon: 'listings' },
    { to: '/app/lots', label: 'Lots', icon: 'inventory' },
    { to: '/app/season', label: 'Season calendar', icon: 'season' },
    { to: '/app/questions', label: 'Farmer questions', icon: 'questions', badge: 'questions' },
    { to: '/app/inquiries', label: 'Buyer inquiries', icon: 'inquiries', badge: 'inquiries' },
    { to: '/app/wanted', label: 'Wanted board', icon: 'wanted' },
    { to: '/app/sms', label: 'SMS log', icon: 'sms' },
  ] },
  { group: 'Insight', items: [
    { to: '/app/reports', label: 'Reports', icon: 'reports' },
    { to: '/app/reviews', label: 'Reviewer pack', icon: 'audit' },
  ] },
]
const ADMIN_NAV = [
  ...OPERATOR_NAV,
  { group: 'Administration', items: [
    { to: '/app/access', label: 'Access requests', icon: 'access', badge: 'pending' },
    { to: '/app/accounts', label: 'Accounts', icon: 'farmers' },
    { to: '/app/rejections', label: 'Rejected readings', icon: 'rejections' },
    { to: '/app/audit', label: 'Audit trail', icon: 'audit' },
  ] },
]
const BUYER_NAV = [{ group: 'Market', items: [
  { to: '/app/inventory', label: 'Inventory', icon: 'inventory', end: true },
  { to: '/app/lots', label: 'Lots', icon: 'listings' },
  { to: '/app/wanted', label: 'Wanted board', icon: 'wanted' },
  { to: '/app/inquiries', label: 'Your questions', icon: 'inquiries' },
] }]
const ROLE_LABEL = { ADMIN: 'Administrator', OPERATOR: 'Operator', BUYER: 'Buyer' }

function Mark() {
  // Sun rising over the river: the same idea as the landing page, drawn small.
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className="h-9 w-9 shrink-0">
      <rect width="36" height="36" rx="9" fill="#0E7490" />
      <path d="M7 24c3-2.2 5-2.2 8 0s5 2.2 8 0 4-2 6-1" fill="none" stroke="#E0F0F4" strokeWidth="2" strokeLinecap="round" />
      <path d="M7 29c3-2.2 5-2.2 8 0s5 2.2 8 0 4-2 6-1" fill="none" stroke="#E0F0F4" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
      <path d="M11 20.5a7 7 0 0 1 14 0Z" fill="#E3A93B" />
    </svg>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const { t } = useLang()
  useEffect(() => { applyTheme(getTheme(), true); return () => applyTheme(getTheme(), false) }, [])
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(0)
  const [finder, setFinder] = useState(false)
  const [newQuestions, setNewQuestions] = useState(0)
  const [pulse, setPulse] = useState({ open: 0, attention: 0 })
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinder((v) => !v) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (user.role !== 'ADMIN') return
    api.accessRequests().then((r) => setPending(Array.isArray(r) ? r.length : 0)).catch(() => {})
  }, [user.role, location.pathname])
  useEffect(() => {
    if (user.role === 'BUYER') return
    api.inquiries().then((r) => setNewQuestions(Array.isArray(r) ? r.filter((q) => q.status === 'NEW').length : 0)).catch(() => {})
  }, [user.role, location.pathname])

  useEffect(() => {
    if (user.role === 'BUYER') return
    api.pulse().then((r) => setPulse({ open: r.counts.open_questions, attention: r.attention.length })).catch(() => {})
  }, [user.role, location.pathname])

  const nav = user.role === 'BUYER' ? BUYER_NAV : user.role === 'ADMIN' ? ADMIN_NAV : OPERATOR_NAV
  const place = user.role === 'ADMIN' ? 'All cooperatives' : [user.cooperative_name, user.county_name && `${user.county_name} County`].filter(Boolean).join(', ')
  const initials = user.full_name.split(' ').filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('')

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        {t('Skip to content')}
      </a>

      <div className="sticky top-0 z-30 flex items-center justify-between bg-night px-4 py-3 text-white lg:hidden">
        <span className="flex items-center gap-2 font-display text-lg font-bold"><Mark />KilimoSmart</span>
        <button type="button" className="flex items-center gap-2 rounded-lg border border-white/30 px-3 py-1.5 text-sm font-semibold" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(!open)}>
          <Icon name={open ? 'close' : 'menu'} className="h-4 w-4" />{open ? 'Close' : 'Menu'}
        </button>
      </div>

      <aside id="sidebar" className={`${open ? 'flex' : 'hidden'} flex-col bg-night text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[17rem] lg:shrink-0`}>
        <div className="hidden items-center gap-3 px-6 pb-5 pt-7 lg:flex">
          <Mark />
          <div>
            <p className="font-display text-xl font-bold leading-none">KilimoSmart</p>
            <p className="mt-1.5 text-xs leading-snug text-white/70">{place}</p>
          </div>
        </div>
        <div className="px-3 pb-3 pt-1">
          <button type="button" onClick={() => { setOpen(false); setFinder(true) }} className="flex w-full items-center gap-3 rounded-lg border border-white/20 px-3 py-2 text-left text-sm text-white/80 hover:bg-white/10">
            <Icon name="search" className="h-4 w-4" /><span className="flex-1">{t('Search')}</span>
            <kbd className="rounded border border-white/30 px-1.5 py-0.5 text-[11px] text-white/70">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
          {nav.map((g) => (
            <div key={g.group} className="mb-5">
              <p className="px-3 pb-1.5 text-[13px] font-medium text-white/60">{t(g.group)}</p>
              <ul className="space-y-0.5">
                {g.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${isActive ? 'bg-white text-night shadow-[inset_3px_0_0_#E3A93B]' : 'text-white/90 hover:bg-white/10'}`
                      }
                    >
                      <Icon name={item.icon} className="h-[18px] w-[18px]" />
                      <span className="flex-1">{t(item.label)}</span>
                      {item.badge === 'pending' && pending > 0 && (
                        <span className="rounded-full bg-[#E3A93B] px-2 py-0.5 text-xs font-bold text-night"><span className="sr-only">{pending} waiting: </span>{pending}</span>
                      )}
                      {item.badge === 'inquiries' && newQuestions > 0 && (
                        <span className="rounded-full bg-[#E3A93B] px-2 py-0.5 text-xs font-bold text-night"><span className="sr-only">{newQuestions} new: </span>{newQuestions}</span>
                      )}
                      {item.badge === 'questions' && pulse.open > 0 && (
                        <span className="rounded-full bg-[#E3A93B] px-2 py-0.5 text-xs font-bold text-night"><span className="sr-only">{pulse.open} waiting: </span>{pulse.open}</span>
                      )}
                      {item.badge === 'pulse' && pulse.attention > 0 && (
                        <span className="rounded-full bg-[#E3A93B] px-2 py-0.5 text-xs font-bold text-night"><span className="sr-only">{pulse.attention} items: </span>{pulse.attention}</span>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <Preferences />
        <div className="flex items-center gap-3 border-t border-white/15 px-5 py-4">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold">{initials}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user.full_name}</p>
            <p className="text-xs text-white/70">{ROLE_LABEL[user.role]}</p>
          </div>
          <button type="button" onClick={logout} className="rounded-lg border border-white/30 p-2 hover:bg-white/10" aria-label={t('Sign out')} title={t('Sign out')}>
            <Icon name="signout" className="h-4 w-4" />
          </button>
        </div>
      </aside>

      <Assistant />
      {finder && <CommandPalette nav={nav} staff={user.role !== 'BUYER'} onClose={() => setFinder(false)} />}

      <main id="main" className="min-w-0 flex-1">
        <OfflineBanner />
        <div className="px-4 py-6 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto w-full max-w-[88rem]">
          <Outlet />
        </div>
        </div>
      </main>
    </div>
  )
}
