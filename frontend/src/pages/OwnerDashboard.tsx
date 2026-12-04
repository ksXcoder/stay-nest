import { useState } from 'react'
import { Link } from 'react-router-dom'
import { assetUrl, getErrorMessage, ownerApi, propertyApi } from '../api'
import { PropertyImagePlaceholder } from '../components/PropertyCard'
import { ApprovalBadge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, StatCard } from '../components/ui'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle, useFetch } from '../hooks'
import type { PropertyCardData } from '../types'
import { TYPE_LABELS, formatRent } from '../utils'

export default function OwnerDashboard() {
  useDocumentTitle('My properties')
  const toast = useToast()
  const stats = useFetch(() => ownerApi.stats(), [])
  const properties = useFetch(() => ownerApi.properties(), [])
  const [toDelete, setToDelete] = useState<PropertyCardData | null>(null)
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    if (!toDelete) return
    setBusy(true)
    try {
      await propertyApi.remove(toDelete.id)
      toast.success('Property deleted')
      setToDelete(null)
      properties.reload()
      stats.reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setToDelete(null)
    } finally {
      setBusy(false)
    }
  }

  const s = stats.data
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Your properties</h1>
          <p className="mt-1 text-sm text-slate-600">New listings go live after an administrator reviews them.</p>
        </div>
        <div className="flex gap-3">
          <Link to="/owner/bookings" className="btn-secondary">
            Booking requests
          </Link>
          <Link to="/owner/properties/new" className="btn-primary">
            Add property
          </Link>
        </div>
      </div>

      {stats.error && <div className="mt-6"><ErrorBanner message={stats.error} onRetry={stats.reload} /></div>}
      {s && (
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Listed properties" value={s.total_properties} />
          <StatCard label="Live" value={s.approved_properties} hint="Visible to students" />
          <StatCard label="Awaiting review" value={s.pending_properties} />
          <StatCard label="Rejected" value={s.rejected_properties} />
          <StatCard label="Booking requests" value={s.total_bookings} />
          <StatCard label="Pending requests" value={s.pending_bookings} hint="Need your answer" />
          <StatCard label="Approved bookings" value={s.approved_bookings} />
        </div>
      )}

      <h2 className="mt-10 text-xl font-bold">Listings</h2>
      <div className="mt-4">
        {properties.loading && <PageLoader label="Loading your properties…" />}
        {properties.error && <ErrorBanner message={properties.error} onRetry={properties.reload} />}
        {properties.data && properties.data.length === 0 && (
          <EmptyState title="You haven’t listed a property yet" text="Add your first hostel or PG with its rooms and photos. It goes live once approved." actionLabel="Add your first property" actionTo="/owner/properties/new" />
        )}
        <ul className="space-y-4">
          {(properties.data ?? []).map((p) => {
            const cover = assetUrl(p.cover_image)
            return (
              <li key={p.id} className="panel flex flex-col gap-4 p-4 sm:flex-row">
                <div className="h-32 w-full shrink-0 overflow-hidden rounded-lg bg-mist sm:w-48">
                  {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <PropertyImagePlaceholder className="h-full w-full" />}
                </div>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">{p.property_name}</h3>
                    <ApprovalBadge status={p.approval_status} />
                  </div>
                  <p className="text-sm text-slate-600">
                    {TYPE_LABELS[p.property_type]} · {p.locality}, {p.city}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {p.starting_rent !== null ? `From ${formatRent(p.starting_rent)} per bed` : 'No rooms'} · {p.total_available_beds} beds free
                  </p>
                  {p.approval_status === 'rejected' && p.rejection_reason && (
                    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                      Rejected: {p.rejection_reason} Edit the listing to resubmit it.
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to={`/properties/${p.id}`} className="btn-secondary btn-sm">
                      View
                    </Link>
                    <Link to={`/owner/properties/${p.id}/edit`} className="btn-secondary btn-sm">
                      Edit and manage rooms
                    </Link>
                    <Link to={`/owner/bookings?property=${p.id}`} className="btn-secondary btn-sm">
                      Requests
                    </Link>
                    <button type="button" className="btn-secondary btn-sm text-red-700" onClick={() => setToDelete(p)}>
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      {toDelete && (
        <ConfirmDialog
          title="Delete this property?"
          message={`“${toDelete.property_name}” and all its rooms and photos will be removed permanently.`}
          confirmLabel="Delete property"
          danger
          busy={busy}
          onConfirm={remove}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  )
}
