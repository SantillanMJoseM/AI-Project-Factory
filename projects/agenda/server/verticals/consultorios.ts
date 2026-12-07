import type { AgendaException, AppointmentStatus, Block } from '../../src/shared/types'
import { addDaysISO, weekdayISO } from '../../src/shared/logic'
import { randomBytes } from 'node:crypto'

/**
 * Vertical consultorios: terminología, catálogo y datos sintéticos.
 * Todo es ficticio; no hay información clínica.
 */
export const vertical = {
  key: 'consultorios',
  name: 'Agenda Consultorios',
  tagline: 'Turnos para sanatorios y consultorios externos',
  terms: {
    category: 'Especialidad',
    professional: 'Profesional',
    service: 'Práctica',
    location: 'Sede',
    room: 'Consultorio',
  },
} as const

export interface DemoLocation {
  id: number
  name: string
  address: string
  phone: string
}
export interface DemoRoom {
  id: number
  locationId: number
  name: string
}
export interface DemoCategory {
  id: number
  name: string
  color: string
}
export interface DemoProfessional {
  id: number
  name: string
  categoryId: number
  locationId: number
}
export interface DemoService {
  id: number
  professionalId: number
  name: string
  durationMin: number
}
export interface DemoSchedule extends Block {
  professionalId: number
}
export interface DemoException {
  professionalId: number | null
  dateFrom: string
  dateTo: string
  type: AgendaException['type']
  reason: string
}
export interface DemoAppointment {
  id: number
  code: string
  patientName: string
  patientPhone: string
  professionalId: number
  serviceId: number
  locationId: number
  roomId: number
  date: string
  start: string
  duration: number
  status: AppointmentStatus
  notes: string | null
}
export interface DemoWaitlistEntry {
  patientName: string
  patientPhone: string
  professionalId: number
  desiredDate: string
}

export interface DemoData {
  locations: DemoLocation[]
  rooms: DemoRoom[]
  categories: DemoCategory[]
  professionals: DemoProfessional[]
  services: DemoService[]
  schedules: DemoSchedule[]
  exceptions: DemoException[]
  appointments: DemoAppointment[]
  waitlist: DemoWaitlistEntry[]
}

const locations: DemoLocation[] = [
  { id: 1, name: 'Sede Centro', address: 'Av. Demo 123', phone: '555-0100' },
  { id: 2, name: 'Sede Norte', address: 'Calle Demo 456', phone: '555-0200' },
]

const rooms: DemoRoom[] = [
  { id: 1, locationId: 1, name: 'Consultorio 1' },
  { id: 2, locationId: 1, name: 'Consultorio 2' },
  { id: 3, locationId: 2, name: 'Consultorio 1' },
]

const categories: DemoCategory[] = [
  { id: 1, name: 'Clínica Médica', color: '#2563eb' },
  { id: 2, name: 'Pediatría', color: '#16a34a' },
  { id: 3, name: 'Dermatología', color: '#db2777' },
  { id: 4, name: 'Cardiología', color: '#dc2626' },
  { id: 5, name: 'Traumatología', color: '#ea580c' },
]

const professionals: DemoProfessional[] = [
  { id: 1, name: 'Dra. Demo Uno', categoryId: 1, locationId: 1 },
  { id: 2, name: 'Dr. Demo Dos', categoryId: 2, locationId: 1 },
  { id: 3, name: 'Dra. Demo Tres', categoryId: 3, locationId: 1 },
  { id: 4, name: 'Dr. Demo Cuatro', categoryId: 4, locationId: 2 },
  { id: 5, name: 'Dra. Demo Cinco', categoryId: 5, locationId: 2 },
]

const services: DemoService[] = [
  { id: 1, professionalId: 1, name: 'Consulta clínica', durationMin: 30 },
  { id: 2, professionalId: 1, name: 'Control clínico', durationMin: 20 },
  { id: 3, professionalId: 2, name: 'Consulta pediátrica', durationMin: 30 },
  { id: 4, professionalId: 2, name: 'Control pediátrico', durationMin: 20 },
  { id: 5, professionalId: 3, name: 'Consulta dermatológica', durationMin: 30 },
  { id: 6, professionalId: 3, name: 'Control dermatológico', durationMin: 15 },
  { id: 7, professionalId: 4, name: 'Consulta cardiológica', durationMin: 40 },
  { id: 8, professionalId: 4, name: 'Electrocardiograma', durationMin: 20 },
  { id: 9, professionalId: 5, name: 'Consulta traumatológica', durationMin: 30 },
  { id: 10, professionalId: 5, name: 'Control traumatológico', durationMin: 20 },
]

const week = [1, 2, 3, 4, 5]
const schedules: DemoSchedule[] = [
  // La clínica médica cubre guardia todos los días para que la demo tenga
  // siempre actividad "de hoy", incluso un domingo.
  ...Array.from({ length: 7 }, (_, weekday) => ({
    professionalId: 1,
    weekday,
    start: '09:00',
    end: '13:00',
  })),
  ...[1, 2, 3, 4, 5, 6].map((weekday) => ({
    professionalId: 2,
    weekday,
    start: '09:00',
    end: '13:00',
  })),
  ...week.map((weekday) => ({ professionalId: 3, weekday, start: '15:00', end: '19:00' })),
  ...week.flatMap((weekday) => [
    { professionalId: 4, weekday, start: '09:00', end: '13:00' },
    { professionalId: 4, weekday, start: '15:00', end: '19:00' },
  ]),
  ...week.flatMap((weekday) => [{ professionalId: 5, weekday, start: '15:00', end: '19:00' }]),
  { professionalId: 5, weekday: 6, start: '09:00', end: '12:00' },
]

const roomByProfessional: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 3, 5: 3 }
const locationByProfessional: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2 }

function hasSchedule(professionalId: number, dateISO: string): boolean {
  const weekday = weekdayISO(dateISO)
  return schedules.some((s) => s.professionalId === professionalId && s.weekday === weekday)
}

function worksAt(professionalId: number, dateISO: string, start: string): boolean {
  const weekday = weekdayISO(dateISO)
  return schedules.some(
    (s) =>
      s.professionalId === professionalId &&
      s.weekday === weekday &&
      start >= s.start &&
      start < s.end,
  )
}

function previousWorkingDate(todayISO: string, professionalId: number, start: string): string {
  let date = addDaysISO(todayISO, -1)
  for (let i = 0; i < 7; i++) {
    if (worksAt(professionalId, date, start)) return date
    date = addDaysISO(date, -1)
  }
  throw new Error(`No working day found for professional ${professionalId}`)
}

function nextWorkingDates(
  todayISO: string,
  professionalId: number,
  count: number,
  start: string,
): string[] {
  const dates: string[] = []
  let date = todayISO
  for (let i = 0; i < 60 && dates.length < count; i++) {
    date = addDaysISO(date, 1)
    if (worksAt(professionalId, date, start)) dates.push(date)
  }
  if (dates.length < count) throw new Error(`Not enough working days for ${professionalId}`)
  return dates
}

export function buildDemoData(todayISO: string): DemoData {
  interface Plan {
    professionalId: number
    date: string
    start: string
    serviceId: number
    status: AppointmentStatus
  }

  const plans: Plan[] = []
  const startByProfessional: Record<number, string> = {
    1: '09:00',
    2: '09:00',
    3: '15:00',
    4: '09:00',
    5: '15:00',
  }
  const future = (id: number, count: number) =>
    nextWorkingDates(todayISO, id, count, startByProfessional[id])
  const past = (id: number) => previousWorkingDate(todayISO, id, startByProfessional[id])
  const tomorrow = addDaysISO(todayISO, 1)

  // Clínica Médica: 8 turnos (guardia diaria).
  plans.push(
    { professionalId: 1, date: past(1), start: '09:00', serviceId: 1, status: 'atendida' },
    { professionalId: 1, date: past(1), start: '09:45', serviceId: 1, status: 'atendida' },
    { professionalId: 1, date: past(1), start: '10:30', serviceId: 2, status: 'ausente' },
    { professionalId: 1, date: todayISO, start: '09:00', serviceId: 1, status: 'atendida' },
    { professionalId: 1, date: todayISO, start: '10:30', serviceId: 1, status: 'en_sala' },
    { professionalId: 1, date: todayISO, start: '11:15', serviceId: 2, status: 'en_sala' },
    { professionalId: 1, date: tomorrow, start: '09:00', serviceId: 1, status: 'confirmada' },
    { professionalId: 1, date: addDaysISO(todayISO, 2), start: '09:45', serviceId: 2, status: 'pendiente' },
  )

  // Pediatría: 7 turnos.
  const p2Dates = future(2, 5)
  plans.push(
    { professionalId: 2, date: past(2), start: '09:00', serviceId: 3, status: 'atendida' },
    { professionalId: 2, date: past(2), start: '10:30', serviceId: 3, status: 'ausente' },
    { professionalId: 2, date: p2Dates[0], start: '09:00', serviceId: 3, status: 'confirmada' },
    { professionalId: 2, date: p2Dates[1], start: '09:00', serviceId: 3, status: 'confirmada' },
    { professionalId: 2, date: p2Dates[2], start: '09:45', serviceId: 4, status: 'pendiente' },
    { professionalId: 2, date: p2Dates[3], start: '09:00', serviceId: 3, status: 'confirmada' },
    { professionalId: 2, date: p2Dates[4], start: '09:00', serviceId: 4, status: 'pendiente' },
  )

  // Dermatología: 6 turnos.
  const p3Dates = future(3, 4)
  plans.push(
    { professionalId: 3, date: past(3), start: '15:00', serviceId: 5, status: 'atendida' },
    { professionalId: 3, date: past(3), start: '15:45', serviceId: 6, status: 'atendida' },
    { professionalId: 3, date: p3Dates[0], start: '15:00', serviceId: 5, status: 'confirmada' },
    { professionalId: 3, date: p3Dates[1], start: '15:00', serviceId: 5, status: 'confirmada' },
    { professionalId: 3, date: p3Dates[2], start: '15:45', serviceId: 6, status: 'pendiente' },
    { professionalId: 3, date: p3Dates[3], start: '15:00', serviceId: 5, status: 'pendiente' },
  )

  // Cardiología: 6 turnos.
  const p4Dates = future(4, 4)
  plans.push(
    { professionalId: 4, date: past(4), start: '09:00', serviceId: 7, status: 'atendida' },
    { professionalId: 4, date: past(4), start: '09:45', serviceId: 8, status: 'atendida' },
    { professionalId: 4, date: p4Dates[0], start: '09:00', serviceId: 7, status: 'confirmada' },
    { professionalId: 4, date: p4Dates[1], start: '09:00', serviceId: 7, status: 'confirmada' },
    { professionalId: 4, date: p4Dates[2], start: '09:45', serviceId: 8, status: 'pendiente' },
    { professionalId: 4, date: p4Dates[3], start: '09:00', serviceId: 7, status: 'cancelada' },
  )

  // Traumatología: 5 turnos; la cancelada reutiliza el horario de una confirmada.
  const p5Dates = future(5, 3)
  plans.push(
    { professionalId: 5, date: past(5), start: '15:00', serviceId: 9, status: 'atendida' },
    { professionalId: 5, date: p5Dates[0], start: '15:00', serviceId: 9, status: 'confirmada' },
    { professionalId: 5, date: p5Dates[0], start: '15:00', serviceId: 9, status: 'cancelada' },
    { professionalId: 5, date: p5Dates[1], start: '15:00', serviceId: 9, status: 'confirmada' },
    { professionalId: 5, date: p5Dates[2], start: '15:45', serviceId: 10, status: 'pendiente' },
  )

  const appointments: DemoAppointment[] = plans.map((plan, index) => {
    const service = services.find((s) => s.id === plan.serviceId)!
    return {
      id: index + 1,
      code: `TUR-${randomBytes(5).toString('hex').toUpperCase()}`,
      patientName: `Paciente Demo ${String(index + 1).padStart(2, '0')}`,
      patientPhone: `+54 351 555 01${String(index + 1).padStart(2, '0')}`,
      professionalId: plan.professionalId,
      serviceId: plan.serviceId,
      locationId: locationByProfessional[plan.professionalId],
      roomId: roomByProfessional[plan.professionalId],
      date: plan.date,
      start: plan.start,
      duration: service.durationMin,
      status: plan.status,
      notes: null,
    }
  })

  // Excepciones en fechas sin turnos, para no contradecir la agenda sembrada.
  const usedDates = new Set(appointments.map((a) => a.date))
  const pickFreeDate = (professionalId: number | null, needsSchedule: boolean): string => {
    let date = tomorrow
    for (let i = 0; i < 14; i++) {
      const used = usedDates.has(date)
      const works =
        professionalId === null || !needsSchedule || hasSchedule(professionalId, date)
      if (!used && works) return date
      date = addDaysISO(date, 1)
    }
    return addDaysISO(todayISO, 30)
  }

  const exceptions: DemoException[] = [
    {
      professionalId: null,
      dateFrom: pickFreeDate(null, false),
      dateTo: pickFreeDate(null, false),
      type: 'feriado',
      reason: 'Feriado demo',
    },
    {
      professionalId: 3,
      dateFrom: pickFreeDate(3, true),
      dateTo: pickFreeDate(3, true),
      type: 'licencia',
      reason: 'Licencia demo',
    },
  ]

  return {
    locations,
    rooms,
    categories,
    professionals,
    services,
    schedules,
    exceptions,
    appointments,
    waitlist: [
      {
        patientName: 'Paciente Demo 33',
        patientPhone: '+54 351 555 0133',
        professionalId: 2,
        desiredDate: p2Dates[0],
      },
      {
        patientName: 'Paciente Demo 34',
        patientPhone: '+54 351 555 0134',
        professionalId: 3,
        desiredDate: p3Dates[0],
      },
      {
        patientName: 'Paciente Demo 35',
        patientPhone: '+54 351 555 0135',
        professionalId: 5,
        desiredDate: p5Dates[1],
      },
    ],
  }
}
