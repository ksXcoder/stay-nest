import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { assetUrl, getErrorMessage, getFieldErrors, propertyApi } from '../api'
import { SelectField, TextArea, TextField } from '../components/forms'
import { ConfirmDialog, ErrorBanner, PageLoader, Spinner } from '../components/ui'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks'
import type { PropertyDetailData, PropertyInput, PropertyType, Room, RoomInput, RoomType } from '../types'
import { ROOM_LABELS, ROOM_TYPES, TYPE_LABELS, isValidPhone } from '../utils'

const COMMON_AMENITIES = ['WiFi', 'AC', 'Laundry', 'Power backup', 'CCTV', 'Geyser', 'Parking', 'Gym', 'Housekeeping', 'Study hall']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_IMAGES = 10

interface RoomDraft {
  room_type: RoomType
  rent: string
  total_beds: string
  facilities: string
}
type RoomErrors = Partial<Record<keyof RoomDraft, string>>

interface Details {
  property_name: string
  property_type: PropertyType
  description: string
  address: string
  locality: string
  city: string
  food_available: boolean
  contact_phone: string
  amenities: string
}
type DetailErrors = Partial<Record<keyof Details, string>>

const emptyDetails: Details = {
  property_name: '',
  property_type: 'pg',
  description: '',
  address: '',
  locality: '',
  city: '',
  food_available: false,
  contact_phone: '',
  amenities: '',
}

const emptyRoom = (type: RoomType = 'single'): RoomDraft => ({ room_type: type, rent: '', total_beds: '', facilities: '' })

function parseAmenities(text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  text.split(',').forEach((raw) => {
    const item = raw.trim()
    if (item && !seen.has(item.toLowerCase())) {
      seen.add(item.toLowerCase())
      result.push(item)
    }
  })
  return result
}

function validateDetails(d: Details): DetailErrors {
  const e: DetailErrors = {}
  if (d.property_name.trim().length < 3) e.property_name = 'Enter a name of at least 3 characters'
  if (d.description.trim().length < 10) e.description = 'Describe the property in at least 10 characters'
  if (d.address.trim().length < 5) e.address = 'Enter the full address'
  if (d.locality.trim().length < 2) e.locality = 'Enter the locality or area'
  if (d.city.trim().length < 2) e.city = 'Enter the city'
  if (!isValidPhone(d.contact_phone)) e.contact_phone = 'Enter a valid phone number (10 to 13 digits)'
  if (parseAmenities(d.amenities).some((a) => a.length > 40)) e.amenities = 'Each facility must be 40 characters or fewer'
  return e
}

function validateRoom(r: RoomDraft): RoomErrors {
  const e: RoomErrors = {}
  const rent = Number(r.rent)
  const beds = Number(r.total_beds)
  if (!r.rent || !Number.isInteger(rent) || rent <= 0 || rent > 1_000_000) e.rent = 'Enter a monthly rent between 1 and 1,000,000'
  if (!r.total_beds || !Number.isInteger(beds) || beds < 1 || beds > 100) e.total_beds = 'Enter between 1 and 100 beds'
  if (r.facilities.length > 300) e.facilities = 'Keep this under 300 characters'
  return e
}

const toRoomInput = (r: RoomDraft): RoomInput => ({
  room_type: r.room_type,
  rent: Number(r.rent),
  total_beds: Number(r.total_beds),
  facilities: r.facilities.trim() || null,
})

const toPropertyInput = (d: Details): PropertyInput => ({
  property_name: d.property_name.trim(),
  property_type: d.property_type,
  description: d.description.trim(),
  address: d.address.trim(),
  locality: d.locality.trim(),
  city: d.city.trim(),
  food_available: d.food_available,
  contact_phone: d.contact_phone.trim(),
  amenities: parseAmenities(d.amenities),
})

const fromProperty = (p: PropertyDetailData): Details => ({
  property_name: p.property_name,
  property_type: p.property_type,
  description: p.description,
  address: p.address,
  locality: p.locality,
  city: p.city,
  food_available: p.food_available,
  contact_phone: p.contact_phone,
  amenities: p.amenities.join(', '),
})

const roomToDraft = (r: Room): RoomDraft => ({
  room_type: r.room_type,
  rent: String(r.rent),
  total_beds: String(r.total_beds),
  facilities: r.facilities ?? '',
})

// ---------- shared pieces ----------

function DetailsFields({ values, errors, onChange }: { values: Details; errors: DetailErrors; onChange: (next: Details) => void }) {
  const set = <K extends keyof Details>(key: K, value: Details[K]) => onChange({ ...values, [key]: value })
  const selected = new Set(parseAmenities(values.amenities).map((a) => a.toLowerCase()))

  const toggleAmenity = (name: string) => {
    const list = parseAmenities(values.amenities)
    const next = selected.has(name.toLowerCase()) ? list.filter((a) => a.toLowerCase() !== name.toLowerCase()) : [...list, name]
    set('amenities', next.join(', '))
  }

  return (
    <div className="space-y-4">
      <TextField label="Property name" value={values.property_name} maxLength={120} onChange={(e) => set('property_name', e.target.value)} error={errors.property_name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Type" value={values.property_type} onChange={(e) => set('property_type', e.target.value as PropertyType)}>
          {(['hostel', 'pg'] as PropertyType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </SelectField>
        <TextField label="Contact phone" type="tel" value={values.contact_phone} onChange={(e) => set('contact_phone', e.target.value)} error={errors.contact_phone} />
      </div>
      <TextArea label="Description" rows={5} maxLength={3000} value={values.description} onChange={(e) => set('description', e.target.value)} error={errors.description} hint="Mention distance to colleges or offices, house rules and what makes the place comfortable." />
      <TextField label="Full address" value={values.address} maxLength={250} onChange={(e) => set('address', e.target.value)} error={errors.address} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Locality" value={values.locality} maxLength={100} onChange={(e) => set('locality', e.target.value)} error={errors.locality} />
        <TextField label="City" value={values.city} maxLength={80} onChange={(e) => set('city', e.target.value)} error={errors.city} />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={values.food_available} onChange={(e) => set('food_available', e.target.checked)} />
        Meals are available
      </label>
      <div>
        <TextField label="Facilities" value={values.amenities} onChange={(e) => set('amenities', e.target.value)} error={errors.amenities} hint="Separate with commas, or tap to add." />
        <div className="mt-2 flex flex-wrap gap-2">
          {COMMON_AMENITIES.map((name) => (
            <button key={name} type="button" aria-pressed={selected.has(name.toLowerCase())} onClick={() => toggleAmenity(name)} className={`rounded-full border px-3 py-1 text-xs font-medium ${selected.has(name.toLowerCase()) ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-300 text-slate-700 hover:bg-mist'}`}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function RoomFields({
  value,
  errors,
  onChange,
  usedTypes,
}: {
  value: RoomDraft
  errors: RoomErrors
  onChange: (next: RoomDraft) => void
  usedTypes: RoomType[]
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField label="Room type" value={value.room_type} onChange={(e) => onChange({ ...value, room_type: e.target.value as RoomType })}>
        {ROOM_TYPES.map((t) => (
          <option key={t} value={t} disabled={usedTypes.includes(t) && t !== value.room_type}>
            {ROOM_LABELS[t]}
          </option>
        ))}
      </SelectField>
      <TextField label="Monthly rent per bed (₹)" type="number" min={1} inputMode="numeric" value={value.rent} onChange={(e) => onChange({ ...value, rent: e.target.value })} error={errors.rent} />
      <TextField label="Total beds" type="number" min={1} max={100} inputMode="numeric" value={value.total_beds} onChange={(e) => onChange({ ...value, total_beds: e.target.value })} error={errors.total_beds} />
      <TextField label="Room facilities (optional)" value={value.facilities} maxLength={300} onChange={(e) => onChange({ ...value, facilities: e.target.value })} error={errors.facilities} placeholder="AC, attached bathroom" />
    </div>
  )
}

function validateFiles(files: File[], existing: number): string | null {
  if (existing + files.length > MAX_IMAGES) return `You can have at most ${MAX_IMAGES} photos per property`
  for (const file of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return `${file.name} is not a JPG, PNG or WebP image`
    if (file.size > MAX_IMAGE_BYTES) return `${file.name} is larger than 5 MB`
  }
  return null
}

// ---------- create ----------

function CreateForm() {
  useDocumentTitle('Add property')
  const navigate = useNavigate()
  const toast = useToast()
  const [details, setDetails] = useState<Details>(emptyDetails)
  const [detailErrors, setDetailErrors] = useState<DetailErrors>({})
  const [rooms, setRooms] = useState<RoomDraft[]>([emptyRoom('single')])
  const [roomErrors, setRoomErrors] = useState<RoomErrors[]>([])
  const [files, setFiles] = useState<File[]>([])
  const [fileError, setFileError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])

  const usedTypes = rooms.map((r) => r.room_type)
  const nextFreeType = ROOM_TYPES.find((t) => !usedTypes.includes(t))

  const pickFiles = (picked: FileList | null) => {
    if (!picked) return
    const merged = [...files, ...Array.from(picked)]
    const problem = validateFiles(merged, 0)
    setFileError(problem)
    if (!problem) setFiles(merged)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const de = validateDetails(details)
    const re = rooms.map(validateRoom)
    setDetailErrors(de)
    setRoomErrors(re)
    setFormError(null)
    if (Object.keys(de).length > 0 || re.some((r) => Object.keys(r).length > 0)) {
      setFormError('Please fix the highlighted fields.')
      return
    }

    setBusy(true)
    let createdId: number | null = null
    try {
      const created = await propertyApi.create({ ...toPropertyInput(details), rooms: rooms.map(toRoomInput) })
      createdId = created.id
      if (files.length > 0) await propertyApi.uploadImages(created.id, files)
      toast.success('Property submitted for review. It goes live once an administrator approves it.')
      navigate('/owner')
    } catch (err) {
      if (createdId !== null) {
        toast.error(`Property saved, but photos could not be uploaded: ${getErrorMessage(err)}`)
        navigate(`/owner/properties/${createdId}/edit`)
      } else {
        const fieldErrors = getFieldErrors(err)
        const mapped: DetailErrors = {}
        Object.entries(fieldErrors).forEach(([key, message]) => {
          if (key in emptyDetails) mapped[key as keyof Details] = message
        })
        setDetailErrors(mapped)
        setFormError(getErrorMessage(err))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/owner" className="link text-sm">
        ← Your properties
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Add a property</h1>
      <p className="mt-1 text-sm text-slate-600">Add the details, rooms and photos. An administrator reviews every listing before students can see it.</p>

      <form onSubmit={submit} noValidate className="mt-6 space-y-10">
        {formError && <ErrorBanner message={formError} />}

        <section>
          <h2 className="mb-4 text-xl font-bold">Details</h2>
          <DetailsFields values={details} errors={detailErrors} onChange={setDetails} />
        </section>

        <section>
          <h2 className="text-xl font-bold">Rooms and beds</h2>
          <p className="mb-4 text-sm text-slate-600">Add each room type with its rent and number of beds. You can change availability later.</p>
          <div className="space-y-4">
            {rooms.map((room, index) => (
              <div key={index} className="panel p-4">
                <RoomFields
                  value={room}
                  errors={roomErrors[index] ?? {}}
                  usedTypes={usedTypes}
                  onChange={(next) => setRooms((current) => current.map((r, i) => (i === index ? next : r)))}
                />
                {rooms.length > 1 && (
                  <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setRooms((current) => current.filter((_, i) => i !== index))}>
                    Remove this room
                  </button>
                )}
              </div>
            ))}
          </div>
          {nextFreeType && (
            <button type="button" className="btn-secondary mt-4" onClick={() => setRooms((current) => [...current, emptyRoom(nextFreeType)])}>
              Add another room type
            </button>
          )}
        </section>

        <section>
          <h2 className="text-xl font-bold">Photos</h2>
          <p className="mb-3 text-sm text-slate-600">JPG, PNG or WebP, up to 5 MB each, at most {MAX_IMAGES}. The first photo is the cover.</p>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { pickFiles(e.target.files); e.target.value = '' }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-brand-800" aria-label="Choose photos" />
          {fileError && <p role="alert" className="mt-2 text-sm text-red-600">{fileError}</p>}
          {previews.length > 0 && (
            <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {previews.map((url, index) => (
                <li key={url} className="relative">
                  <img src={url} alt={`Selected photo ${index + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                  <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-sm font-bold text-red-700">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-6">
          <Link to="/owner" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4 text-white" />}
            Submit for review
          </button>
        </div>
      </form>
    </div>
  )
}

// ---------- edit ----------

function RoomRow({ room, siblings, onChanged }: { room: Room; siblings: RoomType[]; onChanged: () => void }) {
  const toast = useToast()
  const [draft, setDraft] = useState<RoomDraft>(roomToDraft(room))
  const [errors, setErrors] = useState<RoomErrors>({})
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => setDraft(roomToDraft(room)), [room])
  const occupied = room.total_beds - room.available_beds

  const save = async () => {
    const e = validateRoom(draft)
    setErrors(e)
    if (Object.keys(e).length > 0) return
    setBusy(true)
    try {
      await propertyApi.updateRoom(room.id, toRoomInput(draft))
      toast.success('Room updated')
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await propertyApi.deleteRoom(room.id)
      toast.success('Room removed')
      setConfirmDelete(false)
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel p-4">
      <p className="mb-3 text-sm text-slate-600">
        {room.available_beds} of {room.total_beds} beds free · {occupied} taken by approved bookings
      </p>
      <RoomFields value={draft} errors={errors} onChange={setDraft} usedTypes={siblings} />
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy}>
          {busy && <Spinner className="h-3 w-3 text-white" />}
          Save room
        </button>
        <button type="button" className="btn-secondary btn-sm text-red-700" onClick={() => setConfirmDelete(true)} disabled={busy}>
          Remove
        </button>
      </div>
      {confirmDelete && (
        <ConfirmDialog title="Remove this room?" message={`The ${ROOM_LABELS[room.room_type].toLowerCase()} will be removed from this listing.`} confirmLabel="Remove room" danger busy={busy} onConfirm={remove} onCancel={() => setConfirmDelete(false)} />
      )}
    </div>
  )
}

function EditForm({ id }: { id: number }) {
  const toast = useToast()
  const [property, setProperty] = useState<PropertyDetailData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [details, setDetails] = useState<Details>(emptyDetails)
  const [detailErrors, setDetailErrors] = useState<DetailErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [newRoom, setNewRoom] = useState<RoomDraft | null>(null)
  const [newRoomErrors, setNewRoomErrors] = useState<RoomErrors>({})
  const [roomBusy, setRoomBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [imageToDelete, setImageToDelete] = useState<number | null>(null)
  useDocumentTitle(property ? `Edit ${property.property_name}` : 'Edit property')

  const load = () =>
    propertyApi
      .get(id)
      .then((p) => {
        setProperty(p)
        setDetails(fromProperty(p))
      })
      .catch((err: unknown) => setLoadError(getErrorMessage(err)))

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBanner message={loadError} />
        <Link to="/owner" className="link mt-4 inline-block">
          Back to your properties
        </Link>
      </div>
    )
  }
  if (!property) return <PageLoader label="Loading property…" />

  const usedTypes = property.rooms.map((r) => r.room_type)
  const nextFreeType = ROOM_TYPES.find((t) => !usedTypes.includes(t))

  const saveDetails = async (event: FormEvent) => {
    event.preventDefault()
    const errors = validateDetails(details)
    setDetailErrors(errors)
    setFormError(null)
    if (Object.keys(errors).length > 0) {
      setFormError('Please fix the highlighted fields.')
      return
    }
    setSaving(true)
    try {
      const updated = await propertyApi.update(id, toPropertyInput(details))
      setProperty(updated)
      toast.success(property.approval_status === 'rejected' ? 'Saved and resubmitted for review' : 'Property saved')
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const addRoom = async () => {
    if (!newRoom) return
    const errors = validateRoom(newRoom)
    setNewRoomErrors(errors)
    if (Object.keys(errors).length > 0) return
    setRoomBusy(true)
    try {
      await propertyApi.addRoom(id, toRoomInput(newRoom))
      toast.success('Room added')
      setNewRoom(null)
      await load()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setRoomBusy(false)
    }
  }

  const upload = async (picked: FileList | null) => {
    if (!picked || picked.length === 0) return
    const list = Array.from(picked)
    const problem = validateFiles(list, property.images.length)
    setFileError(problem)
    if (problem) return
    setUploading(true)
    try {
      await propertyApi.uploadImages(id, list)
      toast.success(list.length === 1 ? 'Photo uploaded' : 'Photos uploaded')
      await load()
    } catch (err) {
      setFileError(getErrorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  const deleteImage = async () => {
    if (imageToDelete === null) return
    try {
      await propertyApi.deleteImage(id, imageToDelete)
      toast.success('Photo removed')
      await load()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setImageToDelete(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/owner" className="link text-sm">
        ← Your properties
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Edit {property.property_name}</h1>
      {property.approval_status === 'rejected' && (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          This listing was rejected{property.rejection_reason ? `: ${property.rejection_reason}` : '.'} Saving your changes resubmits it for review.
        </div>
      )}
      {property.approval_status === 'pending' && <div className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">This listing is waiting for administrator approval.</div>}

      <form onSubmit={saveDetails} noValidate className="mt-6 space-y-4">
        <h2 className="text-xl font-bold">Details</h2>
        {formError && <ErrorBanner message={formError} />}
        <DetailsFields values={details} errors={detailErrors} onChange={setDetails} />
        <div className="flex justify-end">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving && <Spinner className="h-4 w-4 text-white" />}
            Save details
          </button>
        </div>
      </form>

      <section className="mt-12">
        <h2 className="text-xl font-bold">Rooms and beds</h2>
        <p className="mb-4 text-sm text-slate-600">Bed counts update automatically when you approve or cancel bookings.</p>
        <div className="space-y-4">
          {property.rooms.map((room) => (
            <RoomRow key={room.id} room={room} siblings={usedTypes} onChanged={load} />
          ))}
          {newRoom && (
            <div className="panel border-brand-200 p-4">
              <p className="mb-3 text-sm font-medium">New room type</p>
              <RoomFields value={newRoom} errors={newRoomErrors} onChange={setNewRoom} usedTypes={usedTypes} />
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn-primary btn-sm" onClick={addRoom} disabled={roomBusy}>
                  {roomBusy && <Spinner className="h-3 w-3 text-white" />}
                  Add room
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setNewRoom(null)} disabled={roomBusy}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        {!newRoom && nextFreeType && (
          <button type="button" className="btn-secondary mt-4" onClick={() => { setNewRoomErrors({}); setNewRoom(emptyRoom(nextFreeType)) }}>
            Add a room type
          </button>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-bold">Photos</h2>
        <p className="mb-3 text-sm text-slate-600">
          {property.images.length} of {MAX_IMAGES} photos. The first photo is the cover.
        </p>
        {property.images.length === 0 ? (
          <p className="rounded-lg bg-mist px-4 py-6 text-center text-sm text-slate-600">No photos yet. Listings with photos get more requests.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {property.images.map((image, index) => (
              <li key={image.id} className="relative">
                <img src={assetUrl(image.url) ?? ''} alt={`Property photo ${index + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                <button type="button" aria-label={`Delete photo ${index + 1}`} onClick={() => setImageToDelete(image.id)} className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-sm font-bold text-red-700">
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading || property.images.length >= MAX_IMAGES} onChange={(e) => { void upload(e.target.files); e.target.value = '' }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-brand-800" aria-label="Upload photos" />
          {uploading && <p className="mt-2 flex items-center gap-2 text-sm text-slate-600"><Spinner className="h-4 w-4" /> Uploading…</p>}
          {fileError && <p role="alert" className="mt-2 text-sm text-red-600">{fileError}</p>}
        </div>
      </section>

      {imageToDelete !== null && (
        <ConfirmDialog title="Delete this photo?" message="The photo will be removed from the listing." confirmLabel="Delete photo" danger onConfirm={deleteImage} onCancel={() => setImageToDelete(null)} />
      )}
    </div>
  )
}

export default function PropertyForm() {
  const { id } = useParams()
  if (id === undefined) return <CreateForm />
  const numeric = Number(id)
  if (!Number.isInteger(numeric)) return <ErrorBanner message="Invalid property link." />
  return <EditForm id={numeric} />
}
