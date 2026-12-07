import type { AppointmentStatus, Brand } from './shared/types'

export type { AppointmentStatus, Brand }

export const STATUSES: AppointmentStatus[] = [
  'pendiente',
  'confirmada',
  'en_sala',
  'atendida',
  'ausente',
  'cancelada',
]

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmado',
  en_sala: 'En sala',
  atendida: 'Atendido',
  ausente: 'Ausente',
  cancelada: 'Cancelado',
}

/** Frase principal del turno, en lenguaje claro. */
export const STATUS_HEADLINES: Record<AppointmentStatus, string> = {
  pendiente: 'Tu turno está reservado',
  confirmada: 'Tu turno está confirmado',
  en_sala: 'Estás en sala',
  atendida: 'Tu turno fue atendido',
  ausente: 'El turno figura como ausente',
  cancelada: 'Tu turno fue cancelado',
}

export interface Config {
  vertical: {
    key: string
    name: string
    tagline: string
    terms: Record<string, string>
  }
  demoMode: boolean
  demoCredentials: { username: string; password: string } | null
  timezone: string
  version: string
  commit: string
  brand: Brand
}

export interface Category {
  id: number
  name: string
  color: string
}

export interface Professional {
  id: number
  name: string
  categoryId: number
  categoryName: string
  color: string
  locationId: number
  locationName: string
}

export interface Service {
  id: number
  professionalId: number
  name: string
  durationMin: number
}

export interface Room {
  id: number
  locationId: number
  name: string
}

export interface Location {
  id: number
  name: string
  address: string
  phone: string
  rooms: Room[]
}

export interface Appointment {
  id: number
  code: string
  patientName: string
  patientPhone: string
  professionalId: number
  professionalName: string
  categoryId: number
  categoryName: string
  serviceId: number
  serviceName: string
  locationId: number
  locationName: string
  roomId: number
  roomName: string
  date: string
  start: string
  duration: number
  status: AppointmentStatus
  notes: string | null
  checkedInAt: string | null
  attendedAt: string | null
}

export interface Availability {
  date: string
  duration: number
  slots: string[]
}

export interface Dashboard {
  date: string
  today: string
  statusCounts: Record<AppointmentStatus, number>
  total: number
  occupancy: Array<{
    id: number
    name: string
    categoryName: string
    locationName: string
    capacityMin: number
    bookedMin: number
    occupancy: number
  }>
  byCategory: Array<{ id: number; name: string; color: string; total: number }>
  upcoming: Appointment[]
  week: Array<{ date: string } & Record<AppointmentStatus, number>>
  appointments: Appointment[]
}

export interface WaitlistEntry {
  id: number
  patientName: string
  patientPhone: string
  professionalId: number
  professionalName: string
  desiredDate: string
  createdAt: string
}

export interface AuditEntry {
  id: number
  action: string
  entity: string
  entityId: number | null
  detail: string | null
  createdAt: string
  actor: string | null
}

export interface AdminUser {
  id: number
  username: string
  mustChange: boolean
}
