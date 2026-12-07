export type AppointmentStatus =
  | 'pendiente'
  | 'confirmada'
  | 'en_sala'
  | 'atendida'
  | 'ausente'
  | 'cancelada'

/** Estados que ocupan el horario; ausente y cancelada lo liberan. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  'pendiente',
  'confirmada',
  'en_sala',
  'atendida',
]

export interface Block {
  weekday: number // 0 = domingo
  start: string // HH:mm
  end: string // HH:mm
}

export interface AgendaException {
  dateFrom: string // YYYY-MM-DD
  dateTo: string // YYYY-MM-DD
  type: 'feriado' | 'licencia'
}

export interface SlotOccupant {
  id?: number
  start: string
  duration: number
  status: AppointmentStatus
}

export interface Brand {
  name: string
  info: string
  primary: string
  secondary: string
  watermarkOpacity: number
  hasLogo: boolean
  hasWatermark: boolean
  updatedAt: string | null
}
