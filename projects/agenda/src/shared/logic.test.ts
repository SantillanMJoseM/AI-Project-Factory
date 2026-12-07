import { describe, expect, it } from 'vitest'
import {
  addDaysISO,
  formatDateISO,
  generateSlots,
  hasOverlap,
  isStatusDateCoherent,
  isWithinBlocks,
  minutes,
  weekdayISO,
} from './logic'
import type { Block } from './types'

const weekdays: Block[] = [{ weekday: 1, start: '09:00', end: '10:00' }]
const noExceptions: never[] = []

describe('minutes', () => {
  it('converts HH:mm to minutes since midnight', () => {
    expect(minutes('09:30')).toBe(570)
    expect(minutes('00:00')).toBe(0)
  })
})

describe('hasOverlap', () => {
  it('allows appointments that touch at the edges', () => {
    expect(
      hasOverlap(
        { start: '10:30', duration: 30, status: 'pendiente' },
        [{ start: '10:00', duration: 30, status: 'confirmada' }],
      ),
    ).toBe(false)
  })

  it('detects overlapping appointments', () => {
    expect(
      hasOverlap(
        { start: '10:15', duration: 30, status: 'pendiente' },
        [{ start: '10:00', duration: 30, status: 'confirmada' }],
      ),
    ).toBe(true)
  })

  it('ignores cancelled and absent appointments', () => {
    expect(
      hasOverlap(
        { start: '10:00', duration: 30, status: 'pendiente' },
        [
          { start: '10:00', duration: 30, status: 'cancelada' },
          { start: '10:00', duration: 30, status: 'ausente' },
        ],
      ),
    ).toBe(false)
  })

  it('ignores the appointment being edited', () => {
    expect(
      hasOverlap(
        { id: 7, start: '10:00', duration: 30, status: 'confirmada' },
        [{ id: 7, start: '10:00', duration: 30, status: 'confirmada' }],
      ),
    ).toBe(false)
  })
})

describe('isWithinBlocks', () => {
  it('accepts a slot inside a block', () => {
    expect(isWithinBlocks('2026-12-07', '09:30', 30, weekdays, noExceptions)).toBe(true)
  })

  it('rejects a slot outside the block', () => {
    expect(isWithinBlocks('2026-12-07', '08:30', 30, weekdays, noExceptions)).toBe(false)
  })

  it('rejects a slot that runs past the block end', () => {
    expect(isWithinBlocks('2026-12-07', '09:45', 30, weekdays, noExceptions)).toBe(false)
  })

  it('rejects any slot on an exception day', () => {
    const exceptions = [{ dateFrom: '2026-12-07', dateTo: '2026-12-07', type: 'feriado' as const }]
    expect(isWithinBlocks('2026-12-07', '09:30', 30, weekdays, exceptions)).toBe(false)
  })
})

describe('generateSlots', () => {
  it('returns slots that fit the block', () => {
    expect(generateSlots('2026-12-07', 30, weekdays, noExceptions, [])).toEqual([
      '09:00',
      '09:15',
      '09:30',
    ])
  })

  it('excludes slots overlapping an occupancy', () => {
    expect(
      generateSlots('2026-12-07', 30, weekdays, noExceptions, [
        { start: '09:45', duration: 30, status: 'confirmada' },
      ]),
    ).toEqual(['09:00', '09:15'])
  })

  it('returns nothing when the day is blocked', () => {
    const exceptions = [{ dateFrom: '2026-12-07', dateTo: '2026-12-07', type: 'licencia' as const }]
    expect(generateSlots('2026-12-07', 30, weekdays, exceptions, [])).toEqual([])
  })
})

describe('dates', () => {
  it('formats an instant in Cordoba time', () => {
    expect(formatDateISO(new Date('2026-12-08T02:00:00Z'), 'America/Argentina/Cordoba')).toBe(
      '2026-12-07',
    )
  })

  it('adds days to an ISO date', () => {
    expect(addDaysISO('2026-12-07', 1)).toBe('2026-12-08')
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('computes the weekday in UTC', () => {
    expect(weekdayISO('2026-12-07')).toBe(1)
  })
})

describe('isStatusDateCoherent', () => {
  const today = '2026-12-07'
  it('only lets en_sala happen today', () => {
    expect(isStatusDateCoherent('en_sala', today, today)).toBe(true)
    expect(isStatusDateCoherent('en_sala', '2026-12-06', today)).toBe(false)
  })
  it('keeps attended and absent appointments in the past', () => {
    expect(isStatusDateCoherent('atendida', '2026-12-06', today)).toBe(true)
    expect(isStatusDateCoherent('atendida', '2026-12-08', today)).toBe(false)
    expect(isStatusDateCoherent('ausente', '2026-12-06', today)).toBe(true)
  })
  it('keeps pending and confirmed appointments in the present or future', () => {
    expect(isStatusDateCoherent('pendiente', '2026-12-08', today)).toBe(true)
    expect(isStatusDateCoherent('confirmada', '2026-12-06', today)).toBe(false)
  })
  it('does not constrain cancelled appointments', () => {
    expect(isStatusDateCoherent('cancelada', '2026-12-06', today)).toBe(true)
  })
})
