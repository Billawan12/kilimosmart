import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const OPERATOR_NAV = [
  { to: '/app', label: 'Overview', end: true },
  { to: '/app/farmers', label: 'Farmers' },
  { to: '/app/nodes', label: 'Field nodes' },
  { to: '/app/rules', label: 'Alert rules' },
  { to: '/app/listings', label: 'Listings' },
  { to: '/app/sms', label: 'SMS log' },
  { to: '/app/reports', label: 'Reports' },
]
const BUYER_NAV = [{ to: '/app/inventory', label: 'Inventory', end: true }]
const ROLE_LABEL = { ADMIN: 'Administrator', OPERATOR: 'Operator', BUYER: 'Buyer' }

export default function Layout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])

  const nav = user.role === 'BUYER' ? BUYER_NAV : user.role === 'ADMIN' ? [...OPERATOR_NAV, { to: '/app/access', label: 'Access requests' }, { to: '/app/rejections', label: 'Rejected readings' }] : OPERATOR_NAV
  const place = [user.cooperative_name, user.county_name && `${user.county_name} County`].filter(Boolean).join(', ')

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      <div className="flex items-center justify-between bg-night px-4 py-3 text-white lg:hidden">
        <span className="font-display text-lg font-bold">KilimoSmart</span>
        <button type="button" className="rounded border border-white/40 px-3 py-1 text-sm font-semibold" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(!open)}>
          {open ? 'Close menu' : 'Menu'}
        </button>
      </div>

      <aside id="sidebar" className={`${open ? 'block' : 'hidden'} bg-night text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col`}>
        <div className="hidden px-6 pb-4 pt-6 lg:block">
          <p className="font-display text-xl font-bold">KilimoSmart</p>
          {place && <p className="mt-1 text-sm text-white/75">{place}</p>}
        </div>
        <nav aria-label="Main" className="flex-1 px-3 py-2">
          <ul className="space-y-1">
            {nav.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `block rounded-md px-3 py-2 text-sm font-semibold ${isActive ? 'bg-white text-night' : 'text-white/90 hover:bg-white/10'}`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-t border-white/15 px-6 py-4 text-sm">
          <p className="font-semibold">{user.full_name}</p>
          <p className="text-white/75">{ROLE_LABEL[user.role]}</p>
          <button type="button" onClick={logout} className="mt-3 rounded-md border border-white/50 px-3 py-1.5 font-semibold hover:bg-white/10">
            Sign out
          </button>
        </div>
      </aside>

      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-10">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
