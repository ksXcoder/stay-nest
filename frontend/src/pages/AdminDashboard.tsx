import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { adminApi, assetUrl, getErrorMessage } from '../api'
import { SelectField, TextArea, TextField } from '../components/forms'
import { PropertyImagePlaceholder } from '../components/PropertyCard'
import { ApprovalBadge, BookingBadge, ConfirmDialog, EmptyState, ErrorBanner, Modal, PageLoader, Pagination, Spinner, StatCard } from '../components/ui'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle, useFetch } from '../hooks'
import type { ApprovalStatus, PropertyCardData } from '../types'
import { BOOKING_STATUS_LABELS, ROOM_LABELS, TYPE_LABELS, formatDate, formatRent } from '../utils'

type Tab = 'overview' | 'properties' | 'users' | 'bookings'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'properties', label: 'Listings' },
  { id: 'users', label: 'Users' },
  { id: 'bookings', label: 'Bookings' },
]

function Overview({ goTo }: { goTo: (tab: Tab) => void }) {
  const stats = useFetch(() => adminApi.stats(), [])
  if (stats.loading) return <PageLoader label="Loading statistics…" />
  if (stats.error || !stats.data) return <ErrorBanner message={stats.error ?? 'Could not load statistics'} onRetry={stats.reload} />
  const s = stats.data
  return (
    <div className="space-y-8">
      {s.pending_properties > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            {s.pending_properties} {s.pending_properties === 1 ? 'listing is' : 'listings are'} waiting for review.
          </span>
          <button type="button" className="btn-accent btn-sm" onClick={() => goTo('properties')}>
            Review listings
          </button>
        </div>
      )}
      <section>
        <h2 className="mb-3 text-lg font-bold">People</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Students" value={s.total_students} />
          <StatCard label="Property owners" value={s.total_owners} />
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Listings</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Total properties" value={s.total_properties} />
          <StatCard label="Live" value={s.approved_properties} />
          <StatCard label="Awaiting review" value={s.pending_properties} />
          <StatCard label="Rejected" value={s.rejected_properties} />
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Booking activity</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <StatCard label="Total requests" value={s.total_bookings} />
          <StatCard label="Pending" value={s.pending_bookings} />
          <StatCard label="Approved" value={s.approved_bookings} />
          <StatCard label="Rejected" value={s.rejected_bookings} />
          <StatCard label="Cancelled" value={s.cancelled_bookings} />
        </div>
      </section>
    </div>
  )
}

function RejectModal({ property, onClose, onDone }: { property: PropertyCardData; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setError('Give the owner a reason of at least 3 characters')
      return
    }
    setBusy(true)
    try {
      await adminApi.rejectProperty(property.id, reason.trim())
      toast.success('Listing rejected')
      onDone()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Reject ${property.property_name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextArea label="Reason shown to the owner" rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} error={error} />
        <div className="flex justify-end gap-3">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn-danger" disabled={busy}>
            {busy && <Spinner className="h-4 w-4 text-white" />}
            Reject listing
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Listings() {
  const toast = useToast()
  const [status, setStatus] = useState<ApprovalStatus | ''>('pending')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const list = useFetch(() => adminApi.properties({ approval_status: status, q: search, page }), [status, search, page])
  const [rejecting, setRejecting] = useState<PropertyCardData | null>(null)
  const [removing, setRemoving] = useState<PropertyCardData | null>(null)
  const [working, setWorking] = useState<number | null>(null)

  const approve = async (p: PropertyCardData) => {
    setWorking(p.id)
    try {
      await adminApi.approveProperty(p.id)
      toast.success(`${p.property_name} is now live`)
      list.reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setWorking(null)
    }
  }

  const remove = async () => {
    if (!removing) return
    setWorking(removing.id)
    try {
      await adminApi.removeProperty(removing.id)
      toast.success('Listing removed')
      setRemoving(null)
      list.reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setRemoving(null)
    } finally {
      setWorking(null)
    }
  }

  return (
    <div>
      <form
        className="mb-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSearch(q.trim())
        }}
      >
        <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value as ApprovalStatus | ''); setPage(1) }}>
          <option value="">All</option>
          <option value="pending">Awaiting review</option>
          <option value="approved">Live</option>
          <option value="rejected">Rejected</option>
        </SelectField>
        <TextField label="Search name or city" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn-secondary h-[42px]">
          Search
        </button>
      </form>

      {list.loading && <PageLoader label="Loading listings…" />}
      {list.error && <ErrorBanner message={list.error} onRetry={list.reload} />}
      {!list.loading && list.data && list.data.items.length === 0 && <EmptyState title="No listings here" text={status === 'pending' ? 'Nothing is waiting for review right now.' : 'No listings match these filters.'} />}
      <ul className="space-y-4">
        {(list.data?.items ?? []).map((p) => {
          const cover = assetUrl(p.cover_image)
          return (
            <li key={p.id} className="panel flex flex-col gap-4 p-4 sm:flex-row">
              <div className="h-28 w-full shrink-0 overflow-hidden rounded-lg bg-mist sm:w-40">
                {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <PropertyImagePlaceholder className="h-full w-full" />}
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold">{p.property_name}</h3>
                  <ApprovalBadge status={p.approval_status} />
                </div>
                <p className="text-sm text-slate-600">
                  {TYPE_LABELS[p.property_type]} · {p.locality}, {p.city} · by {p.owner_name}
                </p>
                <p className="text-sm text-slate-600">
                  {p.starting_rent !== null ? `From ${formatRent(p.starting_rent)}` : 'No rooms'} · {p.total_available_beds} beds free · listed {formatDate(p.created_at)}
                </p>
                {p.rejection_reason && <p className="mt-1 text-sm text-red-700">Reason: {p.rejection_reason}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={`/properties/${p.id}`} className="btn-secondary btn-sm">
                    View listing
                  </Link>
                  {p.approval_status !== 'approved' && (
                    <button type="button" className="btn-primary btn-sm" disabled={working === p.id} onClick={() => approve(p)}>
                      Approve
                    </button>
                  )}
                  {p.approval_status !== 'rejected' && (
                    <button type="button" className="btn-secondary btn-sm" onClick={() => setRejecting(p)}>
                      Reject
                    </button>
                  )}
                  <button type="button" className="btn-secondary btn-sm text-red-700" onClick={() => setRemoving(p)}>
                    Remove
                  </button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {list.data && <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onChange={setPage} />}

      {rejecting && (
        <RejectModal
          property={rejecting}
          onClose={() => setRejecting(null)}
          onDone={() => {
            setRejecting(null)
            list.reload()
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Remove this listing?"
          message={`“${removing.property_name}” will be deleted permanently, together with its rooms, photos and booking requests.`}
          confirmLabel="Remove listing"
          danger
          busy={working === removing.id}
          onConfirm={remove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  )
}

function Users() {
  const toast = useToast()
  const [role, setRole] = useState('')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const list = useFetch(() => adminApi.users({ role, q: search, page }), [role, search, page])
  const [working, setWorking] = useState<number | null>(null)

  const toggle = async (id: number, active: boolean) => {
    setWorking(id)
    try {
      await adminApi.setUserActive(id, active)
      toast.success(active ? 'Account reactivated' : 'Account suspended')
      list.reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setWorking(null)
    }
  }

  return (
    <div>
      <form
        className="mb-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSearch(q.trim())
        }}
      >
        <SelectField label="Account type" value={role} onChange={(e) => { setRole(e.target.value); setPage(1) }}>
          <option value="">Everyone</option>
          <option value="student">Students</option>
          <option value="owner">Property owners</option>
          <option value="admin">Administrators</option>
        </SelectField>
        <TextField label="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn-secondary h-[42px]">
          Search
        </button>
      </form>

      {list.loading && <PageLoader label="Loading users…" />}
      {list.error && <ErrorBanner message={list.error} onRetry={list.reload} />}
      {!list.loading && list.data && list.data.items.length === 0 && <EmptyState title="No users found" text="Try a different search or account type." />}
      {list.data && list.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-mist text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Joined</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {list.data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {u.email}
                    <br />
                    {u.phone}
                  </td>
                  <td className="px-4 py-3 capitalize">{u.role}</td>
                  <td className="px-4 py-3">{formatDate(u.created_at)}</td>
                  <td className="px-4 py-3">{u.is_active ? 'Active' : 'Suspended'}</td>
                  <td className="px-4 py-3 text-right">
                    {u.role !== 'admin' && (
                      <button type="button" className="btn-secondary btn-sm" disabled={working === u.id} onClick={() => toggle(u.id, !u.is_active)}>
                        {u.is_active ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onChange={setPage} />}
    </div>
  )
}

function Bookings() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const list = useFetch(() => adminApi.bookings({ status, page }), [status, page])

  return (
    <div>
      <div className="mb-6 max-w-xs">
        <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">All</option>
          {(['pending', 'approved', 'rejected', 'cancelled'] as const).map((s) => (
            <option key={s} value={s}>
              {BOOKING_STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
      </div>
      {list.loading && <PageLoader label="Loading bookings…" />}
      {list.error && <ErrorBanner message={list.error} onRetry={list.reload} />}
      {!list.loading && list.data && list.data.items.length === 0 && <EmptyState title="No bookings yet" text="Booking requests will show up here as students send them." />}
      {list.data && list.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-mist text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Property</th>
                <th className="px-4 py-3 font-medium">Room</th>
                <th className="px-4 py-3 font-medium">Move-in</th>
                <th className="px-4 py-3 font-medium">Beds</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {list.data.items.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">
                    <span className="font-medium">{b.student_name}</span>
                    <br />
                    <span className="text-slate-600">{b.student_email}</span>
                  </td>
                  <td className="px-4 py-3">
                    {b.property_name}
                    <br />
                    <span className="text-slate-600">{b.city}</span>
                  </td>
                  <td className="px-4 py-3">{ROOM_LABELS[b.room_type]}</td>
                  <td className="px-4 py-3">{formatDate(b.move_in_date)}</td>
                  <td className="px-4 py-3">{b.occupants}</td>
                  <td className="px-4 py-3">
                    <BookingBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onChange={setPage} />}
    </div>
  )
}

export default function AdminDashboard() {
  useDocumentTitle('Admin')
  const [tab, setTab] = useState<Tab>('overview')
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold">Administration</h1>
      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Admin sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === t.id ? 'border-brand-700 text-brand-800' : 'border-transparent text-slate-600 hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6" role="tabpanel">
        {tab === 'overview' && <Overview goTo={setTab} />}
        {tab === 'properties' && <Listings />}
        {tab === 'users' && <Users />}
        {tab === 'bookings' && <Bookings />}
      </div>
    </div>
  )
}
