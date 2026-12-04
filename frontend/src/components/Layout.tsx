import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { dashboardPath } from '../utils'

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="StayNest home">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect width="28" height="28" rx="7" className="fill-brand-700" />
        <path d="M6 13.5 14 7l8 6.5V21H6v-7.5Z" className="fill-accent-400" />
        <rect x="11" y="14" width="6" height="7" rx="1" className="fill-brand-700" />
      </svg>
      <span className="font-display text-xl font-bold text-brand-900">StayNest</span>
    </Link>
  )
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-mist'}`

export function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  const signOut = () => {
    logout()
    close()
    navigate('/')
  }

  const links = (
    <>
      <NavLink to="/properties" className={navClass} onClick={close}>
        Browse stays
      </NavLink>
      {user?.role === 'student' && (
        <NavLink to="/student" className={navClass} onClick={close}>
          My bookings
        </NavLink>
      )}
      {user?.role === 'owner' && (
        <>
          <NavLink to="/owner" end className={navClass} onClick={close}>
            My properties
          </NavLink>
          <NavLink to="/owner/bookings" className={navClass} onClick={close}>
            Booking requests
          </NavLink>
        </>
      )}
      {user?.role === 'admin' && (
        <NavLink to="/admin" className={navClass} onClick={close}>
          Admin
        </NavLink>
      )}
    </>
  )

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <>
              <NavLink to="/profile" className={navClass}>
                {user.full_name.split(' ')[0]}
              </NavLink>
              <button type="button" className="btn-secondary btn-sm" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-secondary btn-sm">
                Sign in
              </Link>
              <Link to="/register" className="btn-primary btn-sm">
                Create account
              </Link>
            </>
          )}
        </div>
        <button
          type="button"
          className="rounded-md p-2 text-slate-700 hover:bg-mist md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            {open ? (
              <path d="M5 5l12 12M17 5 5 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {links}
            {user ? (
              <>
                <NavLink to="/profile" className={navClass} onClick={close}>
                  Profile
                </NavLink>
                <button type="button" className="btn-secondary mt-2" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link to="/login" className="btn-secondary" onClick={close}>
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary" onClick={close}>
                  Create account
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}

export function Footer() {
  const { user } = useAuth()
  return (
    <footer className="mt-16 border-t border-slate-200 bg-mist">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
        <p>StayNest helps students and professionals find hostels and PGs, and helps owners fill their beds.</p>
        <div className="flex gap-4">
          <Link to="/properties" className="link">
            Browse stays
          </Link>
          {user ? (
            <Link to={dashboardPath(user.role)} className="link">
              Dashboard
            </Link>
          ) : (
            <Link to="/register" className="link">
              List your property
            </Link>
          )}
        </div>
      </div>
    </footer>
  )
}

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Navbar />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
