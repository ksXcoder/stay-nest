import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { assetUrl, bookingApi, getErrorMessage, propertyApi } from '../api'
import { TextArea, TextField } from '../components/forms'
import { PropertyImagePlaceholder } from '../components/PropertyCard'
import { ApprovalBadge, ErrorBanner, Modal, PageLoader, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle, useFetch } from '../hooks'
import type { PropertyDetailData, Room } from '../types'
import { ROOM_LABELS, TYPE_LABELS, formatRent, todayIso } from '../utils'

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

function BookingModal({ property, room, onClose }: { property: PropertyDetailData; room: Room; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [moveIn, setMoveIn] = useState('')
  const [occupants, setOccupants] = useState('1')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<{ moveIn?: string; occupants?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const today = todayIso()
  const maxBeds = Math.min(room.available_beds, 10)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next: typeof errors = {}
    if (!moveIn) next.moveIn = 'Choose your move-in date'
    else if (moveIn < today) next.moveIn = 'Move-in date cannot be in the past'
    else if (moveIn > addDays(today, 365)) next.moveIn = 'Choose a date within the next 12 months'
    const count = Number(occupants)
    if (!Number.isInteger(count) || count < 1 || count > maxBeds) next.occupants = `Choose between 1 and ${maxBeds} beds`
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length > 0) return

    setBusy(true)
    try {
      await bookingApi.create({ room_id: room.id, move_in_date: moveIn, occupants: count, message: message.trim() || null })
      toast.success('Request sent. The owner will review it soon.')
      onClose()
      navigate('/student')
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Request this room" onClose={onClose}>
      <p className="mb-4 text-sm text-slate-600">
        {property.property_name} · {ROOM_LABELS[room.room_type]} · {formatRent(room.rent)} per bed, monthly
      </p>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <ErrorBanner message={formError} />}
        <TextField label="Move-in date" type="date" min={today} max={addDays(today, 365)} value={moveIn} onChange={(e) => setMoveIn(e.target.value)} error={errors.moveIn} />
        <TextField label="Number of beds" type="number" min={1} max={maxBeds} value={occupants} onChange={(e) => setOccupants(e.target.value)} error={errors.occupants} hint={`${room.available_beds} free in this room`} />
        <TextArea label="Message to the owner (optional)" rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
        <div className="flex justify-end gap-3">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4 text-white" />}
            Send request
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function PropertyDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const location = useLocation()
  const { data: property, loading, error, reload } = useFetch(() => propertyApi.get(id ?? ''), [id, user?.id])
  const [activeImage, setActiveImage] = useState(0)
  const [bookingRoom, setBookingRoom] = useState<Room | null>(null)
  useDocumentTitle(property?.property_name ?? 'Stay details')

  if (loading) return <PageLoader label="Loading stay…" />
  if (error || !property) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBanner message={error ?? 'This property could not be found.'} onRetry={reload} />
        <Link to="/properties" className="link mt-4 inline-block">
          Back to all stays
        </Link>
      </div>
    )
  }

  const images = property.images
  const current = images[Math.min(activeImage, Math.max(images.length - 1, 0))]
  const isPublic = property.approval_status === 'approved'

  const bookAction = (room: Room) => {
    if (room.available_beds === 0) return <span className="text-sm font-medium text-slate-500">Full</span>
    if (!user) {
      return (
        <Link to="/login" state={{ from: location.pathname }} className="btn-primary btn-sm">
          Sign in to request
        </Link>
      )
    }
    if (user.role !== 'student') return <span className="text-xs text-slate-500">Students can request rooms</span>
    if (!isPublic) return <span className="text-xs text-slate-500">Not live yet</span>
    return (
      <button type="button" className="btn-primary btn-sm" onClick={() => setBookingRoom(room)}>
        Request room
      </button>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/properties" className="link text-sm">
        ← All stays
      </Link>

      {!isPublic && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="mr-2">
            <ApprovalBadge status={property.approval_status} />
          </span>
          Only you and administrators can see this listing.
          {property.rejection_reason && <span className="block pt-1">Reason: {property.rejection_reason}</span>}
        </div>
      )}

      <div className="mt-4 grid gap-8 lg:grid-cols-[3fr_2fr]">
        <div>
          <div className="aspect-[16/10] overflow-hidden rounded-xl bg-mist">
            {current ? (
              <img src={assetUrl(current.url) ?? ''} alt={`${property.property_name}, photo ${activeImage + 1}`} className="h-full w-full object-cover" />
            ) : (
              <PropertyImagePlaceholder className="h-full w-full" />
            )}
          </div>
          {images.length > 1 && (
            <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {images.map((image, index) => (
                <li key={image.id}>
                  <button type="button" onClick={() => setActiveImage(index)} aria-label={`Show photo ${index + 1}`} aria-current={index === activeImage} className={`h-16 w-24 overflow-hidden rounded-lg border-2 ${index === activeImage ? 'border-brand-600' : 'border-transparent'}`}>
                    <img src={assetUrl(image.url) ?? ''} alt="" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-8 text-xl font-bold">About this stay</h2>
          <p className="mt-2 whitespace-pre-line text-slate-700">{property.description}</p>

          <h2 className="mt-8 text-xl font-bold">Facilities</h2>
          {property.amenities.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {property.amenities.map((a) => (
                <li key={a} className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800">
                  {a}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-600">The owner hasn’t listed facilities yet.</p>
          )}
        </div>

        <aside className="space-y-6">
          <div className="panel p-5">
            <p className="text-sm font-medium text-brand-700">{TYPE_LABELS[property.property_type]}</p>
            <h1 className="mt-1 text-3xl font-bold leading-tight">{property.property_name}</h1>
            <p className="mt-2 text-slate-700">{property.address}</p>
            <p className="text-sm text-slate-600">
              {property.locality}, {property.city}
            </p>
            <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Meals</dt>
                <dd className="font-medium">{property.food_available ? 'Included' : 'Not included'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Beds free</dt>
                <dd className="font-medium">{property.total_available_beds}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Listed by</dt>
                <dd className="font-medium">{property.owner_name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Contact</dt>
                <dd className="font-medium">
                  <a href={`tel:${property.contact_phone}`} className="link">
                    {property.contact_phone}
                  </a>
                </dd>
              </div>
            </dl>
          </div>

          <div className="panel p-5">
            <h2 className="text-xl font-bold">Rooms and rent</h2>
            {property.rooms.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">No rooms have been added yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200">
                {property.rooms.map((room) => (
                  <li key={room.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold">{ROOM_LABELS[room.room_type]}</p>
                      <p className="text-sm text-slate-600">
                        {formatRent(room.rent)} per bed · {room.available_beds} of {room.total_beds} free
                      </p>
                      {room.facilities && <p className="text-xs text-slate-500">{room.facilities}</p>}
                    </div>
                    {bookAction(room)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {bookingRoom && <BookingModal property={property} room={bookingRoom} onClose={() => setBookingRoom(null)} />}
    </div>
  )
}
