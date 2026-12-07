import type { AgendaException, AppointmentStatus, Block, SlotOccupant } from './types'
import { BLOCKING_STATUSES } from './types'

/** Paso de la grilla de disponibilidad, en minutos. */
export const SLOT_STEP = 15

export function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function formatDateISO(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function addDaysISO(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function weekdayISO(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay()
}

export function hasOverlap(candidate: SlotOccupant, existing: SlotOccupant[]): boolean {
  const start = minutes(candidate.start)
  const end = start + candidate.duration
  return existing.some((other) => {
    if (other.id !== undefined && candidate.id !== undefined && other.id === candidate.id) return false
    if (!BLOCKING_STATUSES.includes(other.status)) return false
    const otherStart = minutes(other.start)
    return start < otherStart + other.duration && otherStart < end
  })
}

function isExceptionDate(iso: string, exceptions: AgendaException[]): boolean {
  return exceptions.some((exception) => iso >= exception.dateFrom && iso <= exception.dateTo)
}

export function isWithinBlocks(
  dateISO: string,
  start: string,
  duration: number,
  blocks: Block[],
  exceptions: AgendaException[],
): boolean {
  if (isExceptionDate(dateISO, exceptions)) return false
  const weekday = weekdayISO(dateISO)
  const startMin = minutes(start)
  const endMin = startMin + duration
  return blocks.some(
    (block) =>
      block.weekday === weekday && startMin >= minutes(block.start) && endMin <= minutes(block.end),
  )
}

export function generateSlots(
  dateISO: string,
  duration: number,
  blocks: Block[],
  exceptions: AgendaException[],
  occupied: SlotOccupant[],
): string[] {
  if (isExceptionDate(dateISO, exceptions)) return []
  const weekday = weekdayISO(dateISO)
  const slots: string[] = []
  for (const block of blocks.filter((b) => b.weekday === weekday)) {
    const end = minutes(block.end)
    for (let start = minutes(block.start); start + duration <= end; start += SLOT_STEP) {
      const hhmm = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`
      if (!hasOverlap({ start: hhmm, duration, status: 'pendiente' }, occupied)) slots.push(hhmm)
    }
  }
  return Array.from(new Set(slots)).sort()
}

/** Coherencia temporal de un estado con la fecha del turno. */
export function isStatusDateCoherent(
  status: AppointmentStatus,
  dateISO: string,
  todayISO: string,
): boolean {
  switch (status) {
    case 'en_sala':
      return dateISO === todayISO
    case 'atendida':
    case 'ausente':
      return dateISO <= todayISO
    case 'pendiente':
    case 'confirmada':
      return dateISO >= todayISO
    case 'cancelada':
      return true
  }
}
