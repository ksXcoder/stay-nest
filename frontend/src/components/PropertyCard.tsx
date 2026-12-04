import { Link } from 'react-router-dom'
import { assetUrl } from '../api'
import type { PropertyCardData } from '../types'
import { ROOM_LABELS, TYPE_LABELS, formatRent } from '../utils'

export function PropertyImagePlaceholder({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center bg-brand-50 text-brand-200 ${className}`} aria-hidden="true">
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
        <path d="M8 27 28 10l20 17v19H8V27Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
        <path d="M23 46V33h10v13" stroke="currentColor" strokeWidth="3" />
      </svg>
    </div>
  )
}

export default function PropertyCard({ property }: { property: PropertyCardData }) {
  const cover = assetUrl(property.cover_image)
  return (
    <Link
      to={`/properties/${property.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-mist">
        {cover ? (
          <img src={cover} alt={`${property.property_name}`} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <PropertyImagePlaceholder className="h-full w-full" />
        )}
        <span className="absolute left-3 top-3 rounded-md bg-white/95 px-2 py-1 text-xs font-semibold text-brand-800">
          {TYPE_LABELS[property.property_type]}
        </span>
        <span
          className={`absolute right-3 top-3 rounded-md px-2 py-1 text-xs font-semibold ${
            property.is_available ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white'
          }`}
        >
          {property.is_available ? `${property.total_available_beds} beds free` : 'Full'}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-lg font-semibold leading-snug group-hover:text-brand-700">{property.property_name}</h3>
        <p className="text-sm text-slate-600">
          {property.locality}, {property.city}
        </p>
        <p className="text-xs text-slate-500">
          {property.room_types.map((t) => ROOM_LABELS[t]).join(', ')}
          {property.food_available ? ' · Meals included' : ''}
        </p>
        <p className="mt-auto pt-2">
          {property.starting_rent !== null ? (
            <>
              <span className="font-display text-xl font-bold text-brand-800">{formatRent(property.starting_rent)}</span>
              <span className="text-sm text-slate-500"> per bed, monthly</span>
            </>
          ) : (
            <span className="text-sm text-slate-500">No rooms listed</span>
          )}
        </p>
      </div>
    </Link>
  )
}
