import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { propertyApi } from '../api'
import { SelectField, TextField } from '../components/forms'
import PropertyCard from '../components/PropertyCard'
import { EmptyState, ErrorBanner, PageLoader, Pagination } from '../components/ui'
import { useDocumentTitle, useFetch } from '../hooks'
import type { PropertyFilters } from '../types'
import { ROOM_LABELS, ROOM_TYPES } from '../utils'

const PAGE_SIZE = 12

const EMPTY_FORM = {
  q: '',
  city: '',
  property_type: '',
  min_rent: '',
  max_rent: '',
  food_available: '',
  room_type: '',
  available_only: '',
  sort: 'newest',
}
type FormState = typeof EMPTY_FORM

function formFromParams(params: URLSearchParams): FormState {
  return {
    q: params.get('q') ?? '',
    city: params.get('city') ?? '',
    property_type: params.get('property_type') ?? '',
    min_rent: params.get('min_rent') ?? '',
    max_rent: params.get('max_rent') ?? '',
    food_available: params.get('food_available') ?? '',
    room_type: params.get('room_type') ?? '',
    available_only: params.get('available_only') ?? '',
    sort: params.get('sort') ?? 'newest',
  }
}

export default function PropertyList() {
  useDocumentTitle('Browse stays')
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<FormState>(() => formFromParams(params))
  const [formError, setFormError] = useState<string | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const paramString = params.toString()

  useEffect(() => {
    setForm(formFromParams(params))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString])

  const cities = useFetch(() => propertyApi.cities(), [])
  const page = Math.max(1, Number(params.get('page')) || 1)
  const results = useFetch(() => {
    const filters: PropertyFilters = { ...formFromParams(params), page: String(page) }
    return propertyApi.list(filters, PAGE_SIZE)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramString])

  const set = (key: keyof FormState) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  const apply = (event: FormEvent) => {
    event.preventDefault()
    const min = form.min_rent === '' ? null : Number(form.min_rent)
    const max = form.max_rent === '' ? null : Number(form.max_rent)
    if ((min !== null && (Number.isNaN(min) || min < 0)) || (max !== null && (Number.isNaN(max) || max < 0))) {
      setFormError('Budget must be a positive number')
      return
    }
    if (min !== null && max !== null && min > max) {
      setFormError('Minimum budget cannot be higher than maximum budget')
      return
    }
    setFormError(null)
    const next = new URLSearchParams()
    Object.entries(form).forEach(([key, value]) => {
      if (value && !(key === 'sort' && value === 'newest')) next.set(key, value.trim())
    })
    setParams(next)
    setShowFilters(false)
  }

  const reset = () => {
    setFormError(null)
    setForm(EMPTY_FORM)
    setParams(new URLSearchParams())
  }

  const changePage = (next: number) => {
    const copy = new URLSearchParams(params)
    copy.set('page', String(next))
    setParams(copy)
    window.scrollTo({ top: 0 })
  }

  const hasFilters = paramString.replace(/(^|&)page=\d+/, '') !== ''

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Browse stays</h1>
          <p className="mt-1 text-sm text-slate-600">
            {results.data ? `${results.data.total} ${results.data.total === 1 ? 'stay' : 'stays'} found` : 'Searching…'}
          </p>
        </div>
        <button type="button" className="btn-secondary lg:hidden" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          {showFilters ? 'Hide filters' : 'Filters'}
        </button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
        <form onSubmit={apply} noValidate className={`${showFilters ? 'block' : 'hidden'} space-y-4 self-start rounded-xl border border-slate-200 p-4 lg:block`} aria-label="Filters">
          <TextField label="Search" placeholder="Name, area or city" value={form.q} onChange={(e) => set('q')(e.target.value)} />
          <SelectField label="City" value={form.city} onChange={(e) => set('city')(e.target.value)}>
            <option value="">All cities</option>
            {(cities.data ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
          <SelectField label="Stay type" value={form.property_type} onChange={(e) => set('property_type')(e.target.value)}>
            <option value="">Hostel or PG</option>
            <option value="hostel">Hostel</option>
            <option value="pg">PG</option>
          </SelectField>
          <SelectField label="Room type" value={form.room_type} onChange={(e) => set('room_type')(e.target.value)}>
            <option value="">Any room</option>
            {ROOM_TYPES.map((t) => (
              <option key={t} value={t}>
                {ROOM_LABELS[t]}
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Min rent (₹)" type="number" min={0} inputMode="numeric" value={form.min_rent} onChange={(e) => set('min_rent')(e.target.value)} />
            <TextField label="Max rent (₹)" type="number" min={0} inputMode="numeric" value={form.max_rent} onChange={(e) => set('max_rent')(e.target.value)} />
          </div>
          <SelectField label="Meals" value={form.food_available} onChange={(e) => set('food_available')(e.target.value)}>
            <option value="">Any</option>
            <option value="true">Meals included</option>
            <option value="false">No meals</option>
          </SelectField>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.available_only === 'true'} onChange={(e) => set('available_only')(e.target.checked ? 'true' : '')} className="h-4 w-4 rounded border-slate-300" />
            Only show stays with free beds
          </label>
          <SelectField label="Sort by" value={form.sort} onChange={(e) => set('sort')(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="price_asc">Rent: low to high</option>
            <option value="price_desc">Rent: high to low</option>
          </SelectField>
          {formError && (
            <p role="alert" className="text-sm text-red-600">
              {formError}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1">
              Apply filters
            </button>
            <button type="button" className="btn-secondary" onClick={reset}>
              Reset
            </button>
          </div>
        </form>

        <div>
          {results.loading && <PageLoader label="Finding stays…" />}
          {results.error && <ErrorBanner message={results.error} onRetry={results.reload} />}
          {!results.loading && results.data && results.data.items.length === 0 && (
            <EmptyState
              title="No stays match these filters"
              text={hasFilters ? 'Try a wider budget, another city, or remove a filter.' : 'No properties have been approved yet. Check back soon.'}
              actionLabel={hasFilters ? 'Clear filters' : undefined}
              onAction={hasFilters ? reset : undefined}
            />
          )}
          {!results.loading && results.data && results.data.items.length > 0 && (
            <>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {results.data.items.map((p) => (
                  <PropertyCard key={p.id} property={p} />
                ))}
              </div>
              <Pagination page={results.data.page} pageSize={PAGE_SIZE} total={results.data.total} onChange={changePage} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
