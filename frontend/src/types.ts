export type Role = 'student' | 'owner' | 'admin'
export type PropertyType = 'hostel' | 'pg'
export type RoomType = 'single' | 'double' | 'triple' | 'dormitory'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected'
export type BookingStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export interface User {
  id: number
  full_name: string
  email: string
  phone: string
  role: Role
  is_active: boolean
  created_at: string
}

export interface Room {
  id: number
  room_type: RoomType
  rent: number
  total_beds: number
  available_beds: number
  facilities: string | null
}

export interface PropertyCardData {
  id: number
  property_name: string
  property_type: PropertyType
  locality: string
  city: string
  food_available: boolean
  starting_rent: number | null
  total_available_beds: number
  is_available: boolean
  room_types: RoomType[]
  cover_image: string | null
  owner_name: string
  approval_status: ApprovalStatus
  rejection_reason: string | null
  created_at: string
}

export interface PropertyImage {
  id: number
  url: string
}

export interface PropertyDetailData extends PropertyCardData {
  description: string
  address: string
  amenities: string[]
  contact_phone: string
  rooms: Room[]
  images: PropertyImage[]
}

export interface Booking {
  id: number
  status: BookingStatus
  move_in_date: string
  occupants: number
  message: string | null
  created_at: string
  updated_at: string
  student_id: number
  student_name: string
  student_email: string
  student_phone: string
  property_id: number
  property_name: string
  city: string
  contact_phone: string
  room_id: number
  room_type: RoomType
  rent: number
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface OwnerStats {
  total_properties: number
  approved_properties: number
  pending_properties: number
  rejected_properties: number
  total_bookings: number
  pending_bookings: number
  approved_bookings: number
}

export interface AdminStats {
  total_students: number
  total_owners: number
  total_properties: number
  approved_properties: number
  pending_properties: number
  rejected_properties: number
  total_bookings: number
  pending_bookings: number
  approved_bookings: number
  rejected_bookings: number
  cancelled_bookings: number
}

export interface RoomInput {
  room_type: RoomType
  rent: number
  total_beds: number
  facilities: string | null
}

export interface PropertyInput {
  property_name: string
  property_type: PropertyType
  description: string
  address: string
  locality: string
  city: string
  food_available: boolean
  contact_phone: string
  amenities: string[]
}

export interface PropertyFilters {
  q?: string
  city?: string
  property_type?: string
  min_rent?: string
  max_rent?: string
  food_available?: string
  room_type?: string
  available_only?: string
  sort?: string
  page?: string
}
