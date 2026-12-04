import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { propertyApi } from '../api'
import { SelectField, TextField } from '../components/forms'
import PropertyCard from '../components/PropertyCard'
import { EmptyState, ErrorBanner, PageLoader } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useDocumentTitle, useFetch } from '../hooks'
import { dashboardPath } from '../utils'

function SearchPanel() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [budget, setBudget] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    if (type) params.set('property_type', type)
    if (budget) params.set('max_rent', budget)
    navigate(`/properties?${params.toString()}`)
  }

  return (
    <form onSubmit={submit} className="rounded-xl border-b-4 border-accent-400 bg-white p-5 shadow-xl" aria-label="Search stays">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end">
        <TextField label="City or locality" placeholder="Try Noida, Koramangala, Kothrud" value={q} onChange={(e) => setQ(e.target.value)} />
        <SelectField label="Stay type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Hostel or PG</option>
          <option value="hostel">Hostel</option>
          <option value="pg">PG</option>
        </SelectField>
        <SelectField label="Monthly budget" value={budget} onChange={(e) => setBudget(e.target.value)}>
          <option value="">Any budget</option>
          <option value="5000">Up to ₹5,000</option>
          <option value="8000">Up to ₹8,000</option>
          <option value="12000">Up to ₹12,000</option>
          <option value="20000">Up to ₹20,000</option>
        </SelectField>
        <button type="submit" className="btn-primary h-[42px]">
          Search stays
        </button>
      </div>
    </form>
  )
}

export default function Landing() {
  useDocumentTitle('Find a hostel or PG')
  const { user } = useAuth()
  const featured = useFetch(() => propertyApi.list({}, 6), [])

  return (
    <>
      <section className="bg-brand-900 pb-16 pt-14 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
            Find a bed that feels like yours, before you reach the city.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-brand-100">
            Compare rent, rooms and meals across reviewed hostels and PGs, then send a booking request straight to the owner.
          </p>
          <div className="mt-8">
            <SearchPanel />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Recently added stays</h2>
            <p className="mt-1 text-sm text-slate-600">Every listing is reviewed before it goes live.</p>
          </div>
          <Link to="/properties" className="link text-sm">
            See all stays
          </Link>
        </div>
        {featured.loading && <PageLoader label="Loading stays…" />}
        {featured.error && <ErrorBanner message={featured.error} onRetry={featured.reload} />}
        {featured.data && featured.data.items.length === 0 && (
          <EmptyState title="No stays are listed yet" text="Owners are adding properties now. Check back soon, or list your own." actionLabel="List your property" actionTo="/register?role=owner" />
        )}
        {featured.data && featured.data.items.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.data.items.map((p) => (
              <PropertyCard key={p.id} property={p} />
            ))}
          </div>
        )}
      </section>

      <section className="bg-mist py-14">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">If you’re looking for a place</h2>
            <ol className="mt-5 space-y-4">
              {[
                ['Search and filter', 'Narrow by city, budget, room type and whether meals are included.'],
                ['Pick a room', 'See exactly how many beds are free in each room type.'],
                ['Send a request', 'Choose your move-in date. The owner approves or declines.'],
              ].map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">{i + 1}</span>
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="text-sm text-slate-600">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-xl bg-white p-6">
            <h2 className="text-2xl font-bold">If you own a hostel or PG</h2>
            <p className="mt-3 text-slate-600">
              List your rooms with photos and rent, keep bed counts up to date, and handle every request from one dashboard.
            </p>
            <Link to={user?.role === 'owner' ? '/owner/properties/new' : user ? dashboardPath(user.role) : '/register?role=owner'} className="btn-accent mt-5">
              {user?.role === 'owner' ? 'Add a property' : user ? 'Open your dashboard' : 'List your property'}
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
