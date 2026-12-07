import { describe, expect, it } from 'vitest'
import { appointmentIcs, icsFilename, zonedToUtc } from './ics'
import type { Appointment } from './types'

const appointment: Appointment = {
  id: 1,
  code: 'TUR-7K2M',
  patientName: 'Ana Pérez',
  patientPhone: '351 555 0101',
  professionalId: 1,
  professionalName: 'Dra. Marta Ruiz',
  categoryId: 1,
  categoryName: 'Clínica médica',
  serviceId: 1,
  serviceName: 'Consulta, control',
  locationId: 1,
  locationName: 'Sede Centro',
  roomId: 1,
  roomName: 'Consultorio 2',
  date: '2026-12-08',
  start: '09:30',
  duration: 30,
  status: 'confirmada',
  notes: null,
  checkedInAt: null,
  attendedAt: null,
}

describe('zonedToUtc', () => {
  it('convierte hora de Córdoba (UTC-3) a UTC', () => {
    expect(zonedToUtc('2026-12-08', '09:30', 'America/Argentina/Cordoba').toISOString()).toBe(
      '2026-12-08T12:30:00.000Z',
    )
  })

  it('respeta el horario de verano de Madrid', () => {
    expect(zonedToUtc('2026-07-01', '09:00', 'Europe/Madrid').toISOString()).toBe('2026-07-01T07:00:00.000Z')
    expect(zonedToUtc('2026-12-01', '09:00', 'Europe/Madrid').toISOString()).toBe('2026-12-01T08:00:00.000Z')
  })

  it('rechaza fechas inválidas', () => {
    expect(() => zonedToUtc('2026-13-01', '09:00', 'UTC')).toThrow('Fecha u hora inválida')
  })
})

describe('appointmentIcs', () => {
  it('genera un evento con inicio, fin y código', () => {
    const ics = appointmentIcs(appointment, 'America/Argentina/Cordoba', new Date('2026-12-01T10:00:00Z'))
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART:20261208T123000Z')
    expect(ics).toContain('DTEND:20261208T130000Z')
    expect(ics).toContain('UID:TUR-7K2M@agenda.jscompany.com.ar')
    expect(ics).toContain('STATUS:CONFIRMED')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('escapa comas y punto y coma', () => {
    const ics = appointmentIcs(appointment, 'America/Argentina/Cordoba')
    expect(ics).toContain('SUMMARY:Consulta\\, control — Dra. Marta Ruiz')
  })

  it('marca como cancelado un turno cancelado', () => {
    const ics = appointmentIcs({ ...appointment, status: 'cancelada' }, 'America/Argentina/Cordoba')
    expect(ics).toContain('STATUS:CANCELLED')
  })

  it('usa un nombre de archivo estable', () => {
    expect(icsFilename('TUR-7K2M')).toBe('turno-TUR-7K2M.ics')
  })
})
