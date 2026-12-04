import { useState } from 'react'
import { Link } from 'react-router-dom'
import { bookingApi, getErrorMessage } from '../api'
import { BookingBadge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, StatCard } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle, useFetch } from '../hooks'
import type { Booking, BookingStatus } from '../types'
import { BOOKING_STATUS_LABELS, ROOM_LABELS, formatDate, formatRent } from '../utils'

const FILTERS: Array<BookingStatus | 'all'> = ['all', 'pending', 'approved', 'rejected', 'cancelled']

export default function StudentDashboard() {
  useDocumentTitle('My bookings')
  const { user } = useAuth()
  const toast = useToast()
  const bookings = useFetch(() => bookingApi.mine(), [])
  const [filter, setFilter] = useState<BookingStatus | 'all'>('all')
  const [toCancel, setToCancel] = useState<Booking | null>(null)
  const [busy, setBusy] = useState(false)

  const all = bookings.data?.items ?? []
  const count = (s: BookingStatus) => all.filter((b) => b.status === s).length
  const visible = filter === 'all' ? all : all.filter((b) => b.status === filter)

  const cancel = async () => {
    if (!toCancel) return
    setBusy(true)
    try {
      await bookingApi.cancel(toCancel.id)
      toast.success('Booking cancelled')
      setToCancel(null)
      bookings.reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setToCancel(null)
      bookings.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi {user?.full_name.split(' ')[0]}, here are your bookings</h1>
          <p className="mt-1 text-sm text-slate-600">Track requests, see owner contact details once approved, and cancel if plans change.</p>
        </div>
        <Link to="/properties" className="btn-primary">
          Find a stay
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="All requests" value={all.length} />
        <StatCard label="Pending" value={count('pending')} />
        <StatCard label="Approved" value={count('approved')} />
        <StatCard label="Closed" value={count('rejected') + count('cancelled')} hint="Rejected or cancelled" />
      </div>

      <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Filter bookings">
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${filter === f ? 'bg-brand-700 text-white' : 'bg-mist text-slate-700 hover:bg-brand-50'}`}>
            {f === 'all' ? 'All' : BOOKING_STATUS_LABELS[f]}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {bookings.loading && <PageLoader label="Loading your bookings…" />}
        {bookings.error && <ErrorBanner message={bookings.error} onRetry={bookings.reload} />}
        {!bookings.loading && bookings.data && visible.length === 0 && (
          <EmptyState
            title={all.length === 0 ? 'No booking requests yet' : `No ${filter} bookings`}
            text={all.length === 0 ? 'Find a hostel or PG you like and send your first request.' : 'Try another filter.'}
            actionLabel={all.length === 0 ? 'Browse stays' : undefined}
            actionTo={all.length === 0 ? '/properties' : undefined}
          />
        )}
        <ul className="space-y-4">
          {visible.map((b) => (
            <li key={b.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/properties/${b.property_id}`} className="text-lg font-semibold hover:text-brand-700">
                    {b.property_name}
                  </Link>
                  <p className="text-sm text-slate-600">
                    {ROOM_LABELS[b.room_type]} · {b.city} · {formatRent(b.rent)} per bed, monthly
                  </p>
                </div>
                <BookingBadge status={b.status} />
              </div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-slate-500">Move-in</dt>
                  <dd className="font-medium">{formatDate(b.move_in_date)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Beds</dt>
                  <dd className="font-medium">{b.occupants}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Requested on</dt>
                  <dd className="font-medium">{formatDate(b.created_at)}</dd>
                </div>
              </dl>
              {b.message && <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm text-slate-700">“{b.message}”</p>}
              {b.status === 'approved' && (
                <p className="mt-3 text-sm text-emerald-800">
                  Approved. Contact the owner on{' '}
                  <a className="link" href={`tel:${b.contact_phone}`}>
                    {b.contact_phone}
                  </a>{' '}
                  to finalise your move-in.
                </p>
              )}
              {(b.status === 'pending' || b.status === 'approved') && (
                <div className="mt-4">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setToCancel(b)}>
                    Cancel booking
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {toCancel && (
        <ConfirmDialog
          title="Cancel this booking?"
          message={
            toCancel.status === 'approved'
              ? `Your approved booking at ${toCancel.property_name} will be cancelled and the bed will be released for other students.`
              : `Your pending request for ${toCancel.property_name} will be withdrawn.`
          }
          confirmLabel="Cancel booking"
          danger
          busy={busy}
          onConfirm={cancel}
          onCancel={() => setToCancel(null)}
        />
      )}
    </div>
  )
}
