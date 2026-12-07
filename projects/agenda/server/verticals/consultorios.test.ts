import { describe, expect, it } from 'vitest'
import { buildDemoData } from './consultorios'
import { isStatusDateCoherent, isWithinBlocks, weekdayISO } from '../../src/shared/logic'
import { BLOCKING_STATUSES } from '../../src/shared/types'

const dates = ['2026-12-07', '2026-12-12', '2026-12-13']

describe.each(dates)('demo data for %s', (today) => {
  const data = buildDemoData(today)

  it('has at least 30 appointments in 5 specialties', () => {
    expect(data.appointments.length).toBeGreaterThanOrEqual(30)
    expect(data.categories).toHaveLength(5)
  })

  it('has the exact status distribution', () => {
    const count = (status: string) =>
      data.appointments.filter((a) => a.status === status).length
    expect(count('atendida')).toBe(9)
    expect(count('ausente')).toBe(2)
    expect(count('en_sala')).toBe(2)
    expect(count('confirmada')).toBe(10)
    expect(count('pendiente')).toBe(7)
    expect(count('cancelada')).toBe(2)
  })

  it('keeps statuses coherent with their dates', () => {
    for (const appointment of data.appointments) {
      expect(isStatusDateCoherent(appointment.status, appointment.date, today)).toBe(true)
    }
  })

  it('never overlaps two blocking appointments of the same professional', () => {
    for (const appointment of data.appointments.filter((a) =>
      BLOCKING_STATUSES.includes(a.status),
    )) {
      const others = data.appointments.filter(
        (other) =>
          other.id !== appointment.id &&
          other.professionalId === appointment.professionalId &&
          other.date === appointment.date &&
          BLOCKING_STATUSES.includes(other.status),
      )
      const start = Number(appointment.start.slice(0, 2)) * 60 + Number(appointment.start.slice(3))
      for (const other of others) {
        const otherStart = Number(other.start.slice(0, 2)) * 60 + Number(other.start.slice(3))
        const overlaps =
          start < otherStart + other.duration && otherStart < start + appointment.duration
        expect(overlaps, `${appointment.code} vs ${other.code}`).toBe(false)
      }
    }
  })

  it('fits every appointment inside its professional schedule', () => {
    for (const appointment of data.appointments) {
      const blocks = data.schedules.filter((s) => s.professionalId === appointment.professionalId)
      const exceptions = data.exceptions
        .filter((e) => e.professionalId === null || e.professionalId === appointment.professionalId)
        .map((e) => ({ dateFrom: e.dateFrom, dateTo: e.dateTo, type: e.type }))
      expect(
        isWithinBlocks(appointment.date, appointment.start, appointment.duration, blocks, exceptions),
        `${appointment.code} on ${appointment.date} at ${appointment.start}`,
      ).toBe(true)
    }
  })

  it('reuses a cancelled slot with an active appointment', () => {
    const cancelled = data.appointments.filter((a) => a.status === 'cancelada')
    expect(
      cancelled.some((c) =>
        data.appointments.some(
          (a) =>
            a.status !== 'cancelada' &&
            a.professionalId === c.professionalId &&
            a.date === c.date &&
            a.start === c.start,
        ),
      ),
    ).toBe(true)
  })

  it('assigns rooms in the professional location and dates on working days', () => {
    for (const appointment of data.appointments) {
      const professional = data.professionals.find((p) => p.id === appointment.professionalId)!
      const room = data.rooms.find((r) => r.id === appointment.roomId)!
      expect(room.locationId).toBe(professional.locationId)
      expect(appointment.locationId).toBe(professional.locationId)
      const worksToday = data.schedules.some(
        (s) => s.professionalId === professional.id && s.weekday === weekdayISO(appointment.date),
      )
      expect(worksToday || appointment.status === 'cancelada').toBe(true)
    }
  })

  it('includes waitlist entries and schedule exceptions', () => {
    expect(data.waitlist.length).toBe(3)
    expect(data.exceptions.some((e) => e.type === 'feriado')).toBe(true)
    expect(data.exceptions.some((e) => e.type === 'licencia')).toBe(true)
    expect(data.locations.length).toBe(2)
    expect(data.rooms.length).toBe(3)
  })
})
