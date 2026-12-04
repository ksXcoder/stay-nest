import axios, { AxiosError } from 'axios'
import type {
  AdminStats,
  ApprovalStatus,
  Booking,
  BookingStatus,
  OwnerStats,
  Page,
  PropertyCardData,
  PropertyDetailData,
  PropertyFilters,
  PropertyImage,
  PropertyInput,
  Role,
  Room,
  RoomInput,
  User,
} from './types'

const TOKEN_KEY = 'staynest_token'

export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (token: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, token)
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* storage unavailable */
    }
  },
}

const baseURL: string = import.meta.env.VITE_API_URL ?? ''

export const http = axios.create({ baseURL })

http.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

http.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const url = error.config?.url ?? ''
    if (error.response?.status === 401 && tokenStore.get() && !url.includes('/auth/login')) {
      tokenStore.clear()
      window.dispatchEvent(new Event('auth:expired'))
    }
    return Promise.reject(error)
  },
)

/** Turn an uploaded-file path from the API into a URL the browser can load. */
export const assetUrl = (path: string | null): string | null => (path ? `${baseURL}${path}` : null)

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) return 'Cannot reach the server. Check that the backend is running and try again.'
    const detail = (error.response.data as { detail?: unknown } | undefined)?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length > 0) return String((detail[0] as { msg?: string }).msg ?? 'Invalid request')
    return `Something went wrong (error ${error.response.status}). Please try again.`
  }
  return 'Something went wrong. Please try again.'
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (axios.isAxiosError(error)) {
    const errors = (error.response?.data as { errors?: Record<string, string> } | undefined)?.errors
    if (errors && typeof errors === 'object') return errors
  }
  return {}
}

// ---------- auth & profile ----------

export interface RegisterPayload {
  full_name: string
  email: string
  phone: string
  password: string
  role: Exclude<Role, 'admin'>
}

interface TokenResponse {
  access_token: string
  user: User
}

export const authApi = {
  login: (email: string, password: string) =>
    http.post<TokenResponse>('/api/auth/login', { email, password }).then((r) => r.data),
  register: (payload: RegisterPayload) =>
    http.post<TokenResponse>('/api/auth/register', payload).then((r) => r.data),
  me: () => http.get<User>('/api/auth/me').then((r) => r.data),
  updateProfile: (data: { full_name: string; phone: string }) =>
    http.patch<User>('/api/users/me', data).then((r) => r.data),
  changePassword: (data: { current_password: string; new_password: string }) =>
    http.post('/api/users/me/password', data).then(() => undefined),
}

// ---------- properties ----------

export const propertyApi = {
  list: (filters: PropertyFilters, pageSize = 12) => {
    const params: Record<string, string | number> = { page_size: pageSize }
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params[key] = value
    })
    return http.get<Page<PropertyCardData>>('/api/properties', { params }).then((r) => r.data)
  },
  cities: () => http.get<string[]>('/api/properties/cities').then((r) => r.data),
  get: (id: number | string) => http.get<PropertyDetailData>(`/api/properties/${id}`).then((r) => r.data),
  create: (data: PropertyInput & { rooms: RoomInput[] }) =>
    http.post<PropertyDetailData>('/api/properties', data).then((r) => r.data),
  update: (id: number, data: PropertyInput) =>
    http.put<PropertyDetailData>(`/api/properties/${id}`, data).then((r) => r.data),
  remove: (id: number) => http.delete(`/api/properties/${id}`).then(() => undefined),
  uploadImages: (id: number, files: File[]) => {
    const form = new FormData()
    files.forEach((file) => form.append('files', file))
    return http.post<PropertyImage[]>(`/api/properties/${id}/images`, form).then((r) => r.data)
  },
  deleteImage: (id: number, imageId: number) =>
    http.delete(`/api/properties/${id}/images/${imageId}`).then(() => undefined),
  addRoom: (id: number, data: RoomInput) =>
    http.post<Room>(`/api/properties/${id}/rooms`, data).then((r) => r.data),
  updateRoom: (roomId: number, data: RoomInput) =>
    http.put<Room>(`/api/rooms/${roomId}`, data).then((r) => r.data),
  deleteRoom: (roomId: number) => http.delete(`/api/rooms/${roomId}`).then(() => undefined),
}

// ---------- owner ----------

export const ownerApi = {
  properties: () => http.get<PropertyCardData[]>('/api/owner/properties').then((r) => r.data),
  stats: () => http.get<OwnerStats>('/api/owner/stats').then((r) => r.data),
  bookings: (params: { status?: string; property_id?: string; page?: number }) =>
    http.get<Page<Booking>>('/api/owner/bookings', { params: { page_size: 50, ...clean(params) } }).then((r) => r.data),
}

// ---------- bookings ----------

export const bookingApi = {
  create: (data: { room_id: number; move_in_date: string; occupants: number; message: string | null }) =>
    http.post<Booking>('/api/bookings', data).then((r) => r.data),
  mine: (status?: BookingStatus) =>
    http.get<Page<Booking>>('/api/bookings/mine', { params: { page_size: 100, ...clean({ status }) } }).then((r) => r.data),
  approve: (id: number) => http.post<Booking>(`/api/bookings/${id}/approve`).then((r) => r.data),
  reject: (id: number) => http.post<Booking>(`/api/bookings/${id}/reject`).then((r) => r.data),
  cancel: (id: number) => http.post<Booking>(`/api/bookings/${id}/cancel`).then((r) => r.data),
}

// ---------- admin ----------

export const adminApi = {
  stats: () => http.get<AdminStats>('/api/admin/stats').then((r) => r.data),
  users: (params: { role?: string; q?: string; page?: number }) =>
    http.get<Page<User>>('/api/admin/users', { params: { page_size: 20, ...clean(params) } }).then((r) => r.data),
  setUserActive: (id: number, is_active: boolean) =>
    http.patch<User>(`/api/admin/users/${id}`, { is_active }).then((r) => r.data),
  properties: (params: { approval_status?: ApprovalStatus | ''; q?: string; page?: number }) =>
    http.get<Page<PropertyCardData>>('/api/admin/properties', { params: { page_size: 20, ...clean(params) } }).then((r) => r.data),
  approveProperty: (id: number) => http.post(`/api/admin/properties/${id}/approve`).then(() => undefined),
  rejectProperty: (id: number, reason: string) =>
    http.post(`/api/admin/properties/${id}/reject`, { reason }).then(() => undefined),
  removeProperty: (id: number) => http.delete(`/api/admin/properties/${id}`).then(() => undefined),
  bookings: (params: { status?: string; page?: number }) =>
    http.get<Page<Booking>>('/api/admin/bookings', { params: { page_size: 20, ...clean(params) } }).then((r) => r.data),
}

function clean<T extends Record<string, unknown>>(params: T): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') result[key] = value
  })
  return result
}
