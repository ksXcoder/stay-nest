import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { bookingApi, getErrorMessage, ownerApi } from '../api'
import { SelectField } from '../components/forms'
import { BookingBadge, ConfirmDialog, EmptyState, ErrorBanner, PageLoader, Spinner } from '../components/ui'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle, useFetch } from '../hooks'
import type { Booking } from '../types'
import { BOOKING_STATUS_LABELS, ROOM_LABELS, formatDate, formatRent } from '../utils'

const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const

export default function OwnerBookings() {
  useDocumentTitle('Booking requests')
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'pending'
  const propertyId = params.get('property') ?? ''

  const bookings = useFetch(
    () => ownerApi.bookings({ status: status === 'all' ? undefined : status, property_id: propertyId || undefined }),
    [status, propertyId],
  )
  const properties = useFetch(() => ownerApi.properties(), [])
  const [working, setWorking] = useState<number | null>(null)
  const [toCancel, setToCancel] = useState<Booking | null>(null)

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }

  const act = async (booking: Booking, action: 'approve' | 'reject' | 'cancel') => {
    setWorking(booking.id)
    try {
      await bookingApi[action](booking.id)
      toast.success(action === 'approve' ? 'Booking approved' : action === 'reject' ? 'Request rejected' : 'Booking cancelled')
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setWorking(null)
      setToCancel(null)
      bookings.reload()
    }
  }

  const items = bookings.data?.items ?? []

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold">Booking requests</h1>
      <p className="mt-1 text-sm text-slate-600">Approving a request reserves the beds. Cancelling an approved booking frees them again.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <SelectField label="Status" value={status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {BOOKING_STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
        <SelectField label="Property" value={propertyId} onChange={(e) => setFilter('property', e.target.value)}>
          <option value="">All properties</option>
          {(properties.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.property_name}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="mt-6">
        {bookings.loading && <PageLoader label="Loading requests…" />}
        {bookings.error && <ErrorBanner message={bookings.error} onRetry={bookings.reload} />}
        {!bookings.loading && bookings.data && items.length === 0 && (
          <EmptyState
            title={status === 'pending' ? 'No pending requests' : 'No requests match these filters'}
            text="Requests from students appear here as soon as they are sent."
            actionLabel="Back to my properties"
            actionTo="/owner"
          />
        )}
        <ul className="space-y-4">
          {items.map((b) => (
            <li key={b.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold">{b.student_name}</p>
                  <p className="text-sm text-slate-600">
                    <a className="link" href={`tel:${b.student_phone}`}>
                      {b.student_phone}
                    </a>{' '}
                    ·{' '}
                    <a className="link" href={`mailto:${b.student_email}`}>
                      {b.student_email}
                    </a>
                  </p>
                </div>
                <BookingBadge status={b.status} />
              </div>
              <p className="mt-3 text-sm">
                <Link to={`/properties/${b.property_id}`} className="link">
                  {b.property_name}
                </Link>{' '}
                · {ROOM_LABELS[b.room_type]} · {formatRent(b.rent)} per bed, monthly
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {b.occupants} {b.occupants === 1 ? 'bed' : 'beds'} from {formatDate(b.move_in_date)} · requested {formatDate(b.created_at)}
              </p>
              {b.message && <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm text-slate-700">“{b.message}”</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {b.status === 'pending' && (
                  <>
                    <button type="button" className="btn-primary btn-sm" disabled={working === b.id} onClick={() => act(b, 'approve')}>
                      {working === b.id && <Spinner className="h-3 w-3 text-white" />}
                      Approve
                    </button>
                    <button type="button" className="btn-secondary btn-sm" disabled={working === b.id} onClick={() => act(b, 'reject')}>
                      Reject
                    </button>
                  </>
                )}
                {b.status === 'approved' && (
                  <button type="button" className="btn-secondary btn-sm" disabled={working === b.id} onClick={() => setToCancel(b)}>
                    Cancel booking
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {toCancel && (
        <ConfirmDialog
          title="Cancel this approved booking?"
          message={`${toCancel.student_name}'s booking will be cancelled and ${toCancel.occupants} ${toCancel.occupants === 1 ? 'bed' : 'beds'} will become available again.`}
          confirmLabel="Cancel booking"
          danger
          busy={working === toCancel.id}
          onConfirm={() => act(toCancel, 'cancel')}
          onCancel={() => setToCancel(null)}
        />
      )}
    </div>
  )
}
