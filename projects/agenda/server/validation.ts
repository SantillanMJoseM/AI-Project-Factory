import type { Db } from './db'
import { minutes } from '../src/shared/logic'

export type CrudPath =
  | 'locations'
  | 'rooms'
  | 'categories'
  | 'professionals'
  | 'services'
  | 'schedules'
  | 'exceptions'

type Values = Record<string, unknown>

export class ValidationError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message)
  }
}

function text(value: unknown, label: string, max: number, required = true): string {
  const result = String(value ?? '').trim()
  if (required && !result) throw new ValidationError(`${label} es obligatorio`)
  if (result.length > max) throw new ValidationError(`${label} no puede superar ${max} caracteres`)
  return result
}

function integer(value: unknown, label: string, min: number, max: number): number {
  const result = Number(value)
  if (!Number.isInteger(result) || result < min || result > max) {
    throw new ValidationError(`${label} debe ser un entero entre ${min} y ${max}`)
  }
  return result
}

function time(value: unknown, label: string): string {
  const result = String(value ?? '')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(result)) {
    throw new ValidationError(`${label} debe tener formato HH:mm`)
  }
  return result
}

function date(value: unknown, label: string): string {
  const result = String(value ?? '')
  const parsed = new Date(`${result}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== result) {
    throw new ValidationError(`${label} debe ser una fecha válida (YYYY-MM-DD)`)
  }
  return result
}

function hex(value: unknown, label: string): string {
  const result = String(value ?? '')
  if (!/^#[0-9a-fA-F]{6}$/.test(result)) {
    throw new ValidationError(`${label} debe ser un color hexadecimal #RRGGBB`)
  }
  return result.toLowerCase()
}

function exists(db: Db, table: string, id: number, label: string): void {
  const row = db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id)
  if (!row) throw new ValidationError(`${label} inexistente`)
}

function assertScheduleFree(
  db: Db,
  professionalId: number,
  weekday: number,
  start: string,
  end: string,
  excludeId?: number,
): void {
  const rows = db
    .prepare(
      'SELECT id, start_time AS start, end_time AS end FROM schedules WHERE professional_id = ? AND weekday = ?',
    )
    .all(professionalId, weekday) as Array<{ id: number; start: string; end: string }>
  const startMin = minutes(start)
  const endMin = minutes(end)
  const overlap = rows.some(
    (row) =>
      row.id !== excludeId &&
      startMin < minutes(row.end) &&
      minutes(row.start) < endMin,
  )
  if (overlap) {
    throw new ValidationError('El horario se superpone con otro bloque del profesional', 409)
  }
}

/**
 * Valida y normaliza un registro de configuración. Para PATCH, `data` debe
 * incluir los valores actuales ya mezclados con los cambios.
 */
export function validateCrud(
  db: Db,
  path: CrudPath,
  data: Values,
  id?: number,
): Values {
  switch (path) {
    case 'locations':
      return {
        name: text(data.name, 'Nombre', 120),
        address: text(data.address, 'Dirección', 200),
        phone: text(data.phone, 'Teléfono', 40, false),
      }

    case 'rooms': {
      const locationId = integer(data.locationId, 'Sede', 1, Number.MAX_SAFE_INTEGER)
      exists(db, 'locations', locationId, 'Sede')
      return { locationId, name: text(data.name, 'Nombre', 120) }
    }

    case 'categories':
      return {
        name: text(data.name, 'Nombre', 120),
        color: data.color === undefined || data.color === null || data.color === ''
          ? '#2563eb'
          : hex(data.color, 'Color'),
      }

    case 'professionals': {
      const categoryId = integer(data.categoryId, 'Especialidad', 1, Number.MAX_SAFE_INTEGER)
      const locationId = integer(data.locationId, 'Sede', 1, Number.MAX_SAFE_INTEGER)
      exists(db, 'categories', categoryId, 'Especialidad')
      exists(db, 'locations', locationId, 'Sede')
      return {
        name: text(data.name, 'Nombre', 120),
        categoryId,
        locationId,
      }
    }

    case 'services': {
      const professionalId = integer(data.professionalId, 'Profesional', 1, Number.MAX_SAFE_INTEGER)
      exists(db, 'professionals', professionalId, 'Profesional')
      return {
        professionalId,
        name: text(data.name, 'Nombre', 120),
        durationMin: integer(data.durationMin, 'Duración', 5, 240),
      }
    }

    case 'schedules': {
      const professionalId = integer(data.professionalId, 'Profesional', 1, Number.MAX_SAFE_INTEGER)
      const weekday = integer(data.weekday, 'Día', 0, 6)
      const start = time(data.start, 'Desde')
      const end = time(data.end, 'Hasta')
      if (minutes(start) >= minutes(end)) {
        throw new ValidationError('“Desde” debe ser anterior a “Hasta”')
      }
      exists(db, 'professionals', professionalId, 'Profesional')
      assertScheduleFree(db, professionalId, weekday, start, end, id)
      return { professionalId, weekday, start, end }
    }

    case 'exceptions': {
      const rawProfessional = data.professionalId
      const professionalId =
        rawProfessional === null || rawProfessional === undefined || rawProfessional === ''
          ? null
          : integer(rawProfessional, 'Profesional', 1, Number.MAX_SAFE_INTEGER)
      if (professionalId !== null) exists(db, 'professionals', professionalId, 'Profesional')
      const dateFrom = date(data.dateFrom, 'Desde')
      const dateTo = date(data.dateTo, 'Hasta')
      if (dateFrom > dateTo) throw new ValidationError('“Desde” no puede ser posterior a “Hasta”')
      const type = String(data.type ?? '')
      if (type !== 'feriado' && type !== 'licencia') {
        throw new ValidationError('El tipo debe ser feriado o licencia')
      }
      return {
        professionalId,
        dateFrom,
        dateTo,
        type,
        reason: text(data.reason, 'Motivo', 300, false),
      }
    }
  }
}
