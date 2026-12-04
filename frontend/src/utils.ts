import type { ApprovalStatus, BookingStatus, PropertyType, Role, RoomType } from './types'

const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
export const formatRent = (amount: number): string => rupee.format(amount)

export function formatDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const ROOM_LABELS: Record<RoomType, string> = {
  single: 'Single room',
  double: 'Double sharing',
  triple: 'Triple sharing',
  dormitory: 'Dormitory',
}
export const ROOM_TYPES: RoomType[] = ['single', 'double', 'triple', 'dormitory']
export const TYPE_LABELS: Record<PropertyType, string> = { hostel: 'Hostel', pg: 'PG' }

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  pending: 'Awaiting review',
  approved: 'Live',
  rejected: 'Rejected',
}

export function dashboardPath(role: Role): string {
  if (role === 'owner') return '/owner'
  if (role === 'admin') return '/admin'
  return '/student'
}

export function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function isValidPhone(value: string): boolean {
  return /^\+?[0-9]{10,13}$/.test(value.replace(/[\s-]/g, ''))
}

export function passwordProblem(value: string): string | null {
  if (value.length < 8) return 'Use at least 8 characters'
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Include at least one letter and one number'
  return null
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}
