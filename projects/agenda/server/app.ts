import express, { type NextFunction, type Request, type Response } from 'express'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  addDaysISO,
  formatDateISO,
  generateSlots,
  hasOverlap,
  isStatusDateCoherent,
  isWithinBlocks,
  weekdayISO,
} from '../src/shared/logic'
import { digitsOnly, normalizeArgentinePhone, sameArgentinePhone, ARGENTINE_NATIONAL_LENGTH } from '../src/shared/phone'
import type { AgendaException, AppointmentStatus, Block } from '../src/shared/types'
import { BLOCKING_STATUSES } from '../src/shared/types'
import { LoginLimiter, passwordProblem, verifyPassword, hashPassword, hashToken, csrfToken } from './auth'
import { validateCrud, ValidationError, type CrudPath } from './validation'
import {
  BrandError,
  deleteBrandImage,
  getBrand,
  getBrandImage,
  parseImageDataUrl,
  setBrand,
  setBrandImage,
  type BrandImageKind,
} from './branding'
import {
  DEMO_ADMIN,
  type Db,
  maybeResetDemo,
  nowIso,
  seedDemo,
  setMeta,
} from './db'
import { vertical } from './verticals/consultorios'

export const SESSION_COOKIE = 'agenda_session'
export const CSRF_COOKIE = 'agenda_csrf'
const SESSION_HOURS = 12

export interface AppOptions {
  demoMode: boolean
  allowedHosts: string[]
  adminToken?: string
  timezone?: string
  distDir?: string
  today?: () => string
  trustProxy?: string
  version?: string
  commit?: string
}

type Row = Record<string, any>

function phoneMatches(stored: string, provided: string): boolean {
  const a = digitsOnly(stored)
  const b = digitsOnly(provided)
  if (b.length < 4 || a.length < 4) return false
  return a.slice(-4) === b.slice(-4)
}

function maskName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Paciente'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`
}

function publicAppointment(row: Row, fullName: boolean): Row {
  return {
    id: row.id,
    code: row.code,
    patientName: fullName ? row.patientName : maskName(row.patientName),
    patientPhone: '',
    professionalId: row.professionalId,
    professionalName: row.professionalName,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    locationId: row.locationId,
    locationName: row.locationName,
    roomId: row.roomId,
    roomName: row.roomName,
    date: row.date,
    start: row.start,
    duration: row.duration,
    status: row.status,
    notes: null,
    checkedInAt: null,
    attendedAt: null,
  }
}

const STATUSES: AppointmentStatus[] = [
  'pendiente',
  'confirmada',
  'en_sala',
  'atendida',
  'ausente',
  'cancelada',
]

function normalizeHost(value: string): string {
  const host = value.trim().toLowerCase()
  if (host.startsWith('[')) {
    const end = host.indexOf(']')
    if (end !== -1) return host.slice(1, end)
  }
  return host.replace(/:\d+$/, '')
}

export function isAllowedHost(host: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true
  return allowed.map(normalizeHost).includes(normalizeHost(host))
}

function cookieValue(req: Request, name: string): string | null {
  const raw = req.headers.cookie
  if (!raw) return null
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

function audit(
  db: Db,
  actorUserId: number | null,
  action: string,
  entity: string,
  entityId: number | null,
  detail?: unknown,
): void {
  db.prepare(
    'INSERT INTO audit_log (actor_user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(actorUserId, action, entity, entityId, detail ? JSON.stringify(detail) : null, nowIso())
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    String((error as { code?: unknown }).code).startsWith('SQLITE_CONSTRAINT')
  )
}

const APPOINTMENT_SELECT = `
  SELECT a.id, a.code, a.patient_name AS patientName, a.patient_phone AS patientPhone,
         a.professional_id AS professionalId, p.name AS professionalName,
         p.category_id AS categoryId, c.name AS categoryName,
         a.service_id AS serviceId, s.name AS serviceName,
         a.location_id AS locationId, l.name AS locationName,
         a.room_id AS roomId, r.name AS roomName,
         a.date, a.start_time AS start, a.duration_min AS duration,
         a.status, a.notes, a.checked_in_at AS checkedInAt, a.attended_at AS attendedAt
  FROM appointments a
  JOIN professionals p ON p.id = a.professional_id
  JOIN categories c ON c.id = p.category_id
  JOIN services s ON s.id = a.service_id
  JOIN locations l ON l.id = a.location_id
  JOIN rooms r ON r.id = a.room_id
`

function appointmentByCode(db: Db, code: string): Row | undefined {
  return db.prepare(`${APPOINTMENT_SELECT} WHERE a.code = ?`).get(code) as Row | undefined
}

function appointmentById(db: Db, id: number): Row | undefined {
  return db.prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`).get(id) as Row | undefined
}

function newCode(db: Db): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (;;) {
    const raw = randomBytes(10)
    let code = 'TUR-'
    for (const byte of raw) code += alphabet[byte % alphabet.length]
    const exists = db.prepare('SELECT 1 FROM appointments WHERE code = ?').get(code)
    if (!exists) return code
  }
}

interface BookingInput {
  professionalId: number
  serviceId: number
  date: string
  start: string
  patientName: string
  patientPhone: string
  notes?: string | null
  roomId?: number
  excludeId?: number
}

function validateBooking(
  db: Db,
  input: BookingInput,
  today: string,
): { error: string } | { service: Row; professional: Row; roomId: number } {
  const professional = db
    .prepare('SELECT * FROM professionals WHERE id = ?')
    .get(input.professionalId) as Row | undefined
  const service = db
    .prepare('SELECT * FROM services WHERE id = ?')
    .get(input.serviceId) as Row | undefined
  if (!professional) return { error: 'Profesional inexistente' }
  if (!service || service.professional_id !== professional.id) {
    return { error: 'Práctica inexistente para el profesional' }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { error: 'Fecha inválida' }
  if (!/^\d{2}:\d{2}$/.test(input.start)) return { error: 'Horario inválido' }
  if (input.date < today) return { error: 'No se pueden reservar fechas pasadas' }
  if (!input.patientName?.trim()) return { error: 'Falta el nombre del paciente' }
  if (!input.patientPhone?.trim()) return { error: 'Falta el teléfono del paciente' }

  const blocks = (
    db
      .prepare('SELECT weekday, start_time AS start, end_time AS end FROM schedules WHERE professional_id = ?')
      .all(professional.id) as Block[]
  ).map((b) => ({ weekday: b.weekday, start: b.start, end: b.end }))
  const exceptions = (
    db
      .prepare(
        'SELECT date_from AS dateFrom, date_to AS dateTo, type FROM schedule_exceptions WHERE professional_id IS NULL OR professional_id = ?',
      )
      .all(professional.id) as AgendaException[]
  ).map((e) => ({ dateFrom: e.dateFrom, dateTo: e.dateTo, type: e.type }))

  if (!isWithinBlocks(input.date, input.start, service.duration_min, blocks, exceptions)) {
    return { error: 'El horario está fuera de la agenda del profesional' }
  }

  const occupied = (
    db
      .prepare(
        'SELECT id, start_time AS start, duration_min AS duration, status FROM appointments WHERE professional_id = ? AND date = ?',
      )
      .all(professional.id, input.date) as Row[]
  ).map((row) => ({
    id: row.id,
    start: row.start,
    duration: row.duration,
    status: row.status as AppointmentStatus,
  }))

  if (
    hasOverlap(
      {
        id: input.excludeId,
        start: input.start,
        duration: service.duration_min,
        status: 'pendiente',
      },
      occupied,
    )
  ) {
    return { error: 'El horario ya está ocupado' }
  }

  const rooms = db
    .prepare('SELECT id FROM rooms WHERE location_id = ? ORDER BY id')
    .all(professional.location_id) as Row[]
  const roomId = input.roomId ?? rooms[0]?.id
  if (!roomId || !rooms.some((r) => r.id === roomId)) {
    return { error: 'Consultorio inexistente para la sede del profesional' }
  }
  return { service, professional, roomId }
}

function appointmentInsert(
  db: Db,
  input: BookingInput,
  today: string,
): { error: string } | { code: string } {
  const validation = validateBooking(db, input, today)
  if ('error' in validation) return validation
  const code = newCode(db)
  db.prepare(
    `INSERT INTO appointments
      (code, patient_name, patient_phone, professional_id, service_id, location_id, room_id,
       date, start_time, duration_min, status, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`,
  ).run(
    code,
    input.patientName.trim(),
    input.patientPhone.trim(),
    input.professionalId,
    input.serviceId,
    validation.professional.location_id,
    validation.roomId,
    input.date,
    input.start,
    validation.service.duration_min,
    input.notes?.trim() || null,
    nowIso(),
  )
  return { code }
}

export function createApp(db: Db, options: AppOptions): express.Express {
  const timezone = options.timezone ?? 'America/Argentina/Cordoba'
  const today = options.today ?? (() => formatDateISO(new Date(), timezone))
  const loginLimiter = new LoginLimiter()
  const writeLimiter = new LoginLimiter(30, 10 * 60_000)
  const readLimiter = new LoginLimiter(60, 10 * 60_000)

  const app = express()
  const brandDefaults = { name: vertical.name, info: vertical.tagline }
  const trustProxy = (options.trustProxy ?? process.env.TRUST_PROXY ?? '').trim()
  if (trustProxy && trustProxy !== 'true' && trustProxy !== 'false') {
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy)
  } else {
    app.set('trust proxy', false)
  }
  app.disable('x-powered-by')
  app.use(express.json({ limit: '1mb' }))
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    )
    if (req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    next()
  })

  app.use((req, res, next) => {
    const host = req.headers.host ?? ''
    if (!isAllowedHost(host, options.allowedHosts)) {
      res.status(400).json({ error: 'Host no permitido' })
      return
    }
    const origin = req.headers.origin
    if (origin && req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        const originHost = new URL(origin).hostname
        if (!isAllowedHost(originHost, options.allowedHosts) && normalizeHost(originHost) !== normalizeHost(host)) {
          res.status(403).json({ error: 'Origen no permitido' })
          return
        }
      } catch {
        res.status(403).json({ error: 'Origen inválido' })
        return
      }
    }
    next()
  })

  app.use((req, res, next) => {
    maybeResetDemo(db, today(), options.demoMode)
    next()
  })

  function currentUser(req: Request): Row | null {
    const token = cookieValue(req, SESSION_COOKIE)
    if (!token) return null
    const tokenHash = hashToken(token)
    const session = db
      .prepare(
        `SELECT s.token, s.expires_at AS expiresAt, u.id, u.username, u.must_change AS mustChange
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
      )
      .get(tokenHash) as Row | undefined
    if (!session) return null
    if (session.expiresAt < nowIso()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash)
      return null
    }
    return { ...session, csrf: csrfToken(token) }
  }

  function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const user = currentUser(req)
    if (!user) {
      res.status(401).json({ error: 'No autenticado' })
      return
    }
    if (user.mustChange && req.path !== '/api/auth/change-password') {
      res.status(403).json({ error: 'change_password_required' })
      return
    }
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    if (
      mutating &&
      (req.path.startsWith('/api/admin') || req.path === '/api/auth/change-password')
    ) {
      const header = String(req.headers['x-csrf-token'] ?? '')
      const cookie = cookieValue(req, CSRF_COOKIE)
      if (!header || !cookie || header !== cookie || header !== user.csrf) {
        res.status(403).json({ error: 'Token CSRF inválido' })
        return
      }
    }
    ;(req as Request & { user?: Row }).user = user
    next()
  }

  function rateLimitWrites(req: Request, res: Response, next: NextFunction): void {
    const key = req.ip ?? 'unknown'
    if (writeLimiter.blocked(key)) {
      res.status(429).json({ error: 'Demasiadas solicitudes, intente más tarde' })
      return
    }
    writeLimiter.fail(key)
    next()
  }

  function rateLimitReads(req: Request, res: Response, next: NextFunction): void {
    const key = req.ip ?? 'unknown'
    if (readLimiter.blocked(key)) {
      res.status(429).json({ error: 'Demasiadas consultas, intente más tarde' })
      return
    }
    readLimiter.fail(key)
    next()
  }

  // ---------- Configuración y catálogo público ----------

  app.get('/api/config', (_req, res) => {
    res.json({
      vertical,
      demoMode: options.demoMode,
      demoCredentials: options.demoMode ? DEMO_ADMIN : null,
      timezone,
      version: options.version || 'dev',
      commit: options.commit || 'local',
      brand: getBrand(db, brandDefaults),
    })
  })

  app.get('/api/public/branding/:kind', (req, res) => {
    const kind = req.params.kind as BrandImageKind
    if (kind !== 'logo' && kind !== 'watermark') {
      res.status(404).json({ error: 'Imagen inexistente' })
      return
    }
    const image = getBrandImage(db, kind)
    if (!image) {
      res.status(404).json({ error: 'Imagen inexistente' })
      return
    }
    res
      .set('Cache-Control', 'public, max-age=300')
      .set('X-Content-Type-Options', 'nosniff')
      .type(image.mime)
      .send(image.data)
  })

  app.get('/api/public/categories', (_req, res) => {
    res.json(db.prepare('SELECT id, name, color FROM categories ORDER BY name').all())
  })

  app.get('/api/public/locations', (_req, res) => {
    const locations = db.prepare('SELECT id, name, address, phone FROM locations ORDER BY name').all() as Row[]
    const rooms = db.prepare('SELECT id, location_id AS locationId, name FROM rooms ORDER BY name').all() as Row[]
    res.json(locations.map((l) => ({ ...l, rooms: rooms.filter((r) => r.locationId === l.id) })))
  })

  app.get('/api/public/professionals', (req, res) => {
    const categoryId = Number(req.query.categoryId) || null
    const rows = db
      .prepare(
        `SELECT p.id, p.name, p.category_id AS categoryId, c.name AS categoryName, c.color,
                p.location_id AS locationId, l.name AS locationName
         FROM professionals p
         JOIN categories c ON c.id = p.category_id
         JOIN locations l ON l.id = p.location_id
         ${categoryId ? 'WHERE p.category_id = ?' : ''}
         ORDER BY c.name, p.name`,
      )
      .all(...(categoryId ? [categoryId] : []))
    res.json(rows)
  })

  app.get('/api/public/services', (req, res) => {
    const professionalId = Number(req.query.professionalId) || null
    if (!professionalId) {
      res.status(400).json({ error: 'Falta professionalId' })
      return
    }
    res.json(
      db
        .prepare(
          'SELECT id, professional_id AS professionalId, name, duration_min AS durationMin FROM services WHERE professional_id = ? ORDER BY name',
        )
        .all(professionalId),
    )
  })

  app.get('/api/public/availability', (req, res) => {
    const professionalId = Number(req.query.professionalId)
    const serviceId = Number(req.query.serviceId)
    const date = String(req.query.date ?? '')
    if (!professionalId || !serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Parámetros inválidos' })
      return
    }
    const service = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId) as Row | undefined
    if (!service || service.professional_id !== professionalId) {
      res.status(400).json({ error: 'Práctica inexistente para el profesional' })
      return
    }
    const blocks = db
      .prepare('SELECT weekday, start_time AS start, end_time AS end FROM schedules WHERE professional_id = ?')
      .all(professionalId) as Block[]
    const exceptions = db
      .prepare(
        'SELECT date_from AS dateFrom, date_to AS dateTo, type FROM schedule_exceptions WHERE professional_id IS NULL OR professional_id = ?',
      )
      .all(professionalId) as AgendaException[]
    const occupied = db
      .prepare(
        'SELECT id, start_time AS start, duration_min AS duration, status FROM appointments WHERE professional_id = ? AND date = ?',
      )
      .all(professionalId, date) as Row[]
    res.json({
      date,
      duration: service.duration_min,
      slots: generateSlots(
        date,
        service.duration_min,
        blocks,
        exceptions,
        occupied.map((row) => ({
          id: row.id,
          start: row.start,
          duration: row.duration,
          status: row.status,
        })),
      ),
    })
  })

  app.post('/api/public/appointments', rateLimitWrites, (req, res) => {
    const body = req.body ?? {}
    const result = appointmentInsert(
      db,
      {
        professionalId: Number(body.professionalId),
        serviceId: Number(body.serviceId),
        date: String(body.date ?? ''),
        start: String(body.start ?? ''),
        patientName: String(body.patientName ?? ''),
        patientPhone: String(body.patientPhone ?? ''),
        notes: body.notes ? String(body.notes) : null,
      },
      today(),
    )
    if ('error' in result) {
      res.status(409).json(result)
      return
    }
    res.status(201).json({ code: result.code, appointment: appointmentByCode(db, result.code) })
  })

  app.get('/api/public/appointments/:code', rateLimitReads, (req, res) => {
    const appointment = appointmentByCode(db, req.params.code.toUpperCase())
    if (!appointment) {
      res.status(404).json({ error: 'Turno inexistente' })
      return
    }
    res.json(publicAppointment(appointment, false))
  })

  app.post('/api/public/appointments/lookup', rateLimitReads, (req, res) => {
    const body = req.body ?? {}
    const code = String(body.code ?? '').trim().toUpperCase()
    const phone = String(body.phone ?? '')
    if (!code || !phone) {
      res.status(400).json({ error: 'Código y últimos 4 dígitos del teléfono son obligatorios' })
      return
    }
    const appointment = appointmentByCode(db, code)
    if (!appointment || !phoneMatches(appointment.patientPhone, phone)) {
      res.status(404).json({ error: 'Turno inexistente o teléfono incorrecto' })
      return
    }
    res.json(publicAppointment(appointment, true))
  })

  app.post('/api/public/appointments/by-phone', rateLimitReads, (req, res) => {
    const phone = normalizeArgentinePhone(String((req.body ?? {}).phone ?? ''))
    if (phone.length !== ARGENTINE_NATIONAL_LENGTH) {
      res.status(400).json({ error: 'Ingresá un teléfono argentino completo de 10 dígitos' })
      return
    }
    const rows = db
      .prepare(
        `${APPOINTMENT_SELECT} WHERE a.date >= ? AND a.status IN ('pendiente','confirmada')
         ORDER BY a.date, a.start_time LIMIT 500`,
      )
      .all(today()) as Row[]
    const matches = rows
      .filter((row) => sameArgentinePhone(String(row.patientPhone), phone))
      .slice(0, 20)
      .map((row) => publicAppointment(row, false))
    res.json(matches)
  })

  app.post('/api/public/appointments/:code/cancel', rateLimitWrites, (req, res) => {
    const body = req.body ?? {}
    const phone = String(body.phone ?? '')
    if (!phone) {
      res.status(400).json({ error: 'Ingresá los últimos 4 dígitos del teléfono' })
      return
    }
    const appointment = appointmentByCode(db, req.params.code.toUpperCase())
    if (!appointment || !phoneMatches(appointment.patientPhone, phone)) {
      res.status(404).json({ error: 'Turno inexistente o teléfono incorrecto' })
      return
    }
    if (!['pendiente', 'confirmada'].includes(appointment.status)) {
      res.status(409).json({ error: 'El turno ya no se puede cancelar' })
      return
    }
    if (appointment.date < today()) {
      res.status(409).json({ error: 'El turno ya pasó' })
      return
    }
    db.prepare("UPDATE appointments SET status = 'cancelada' WHERE id = ?").run(appointment.id)
    audit(db, null, 'cancel', 'appointment', appointment.id, { code: appointment.code, source: 'public' })
    res.json({ ok: true })
  })

  app.post('/api/public/waitlist', rateLimitWrites, (req, res) => {
    const body = req.body ?? {}
    const name = String(body.patientName ?? '').trim()
    const phone = String(body.patientPhone ?? '').trim()
    const professionalId = Number(body.professionalId)
    const desiredDate = String(body.desiredDate ?? '')
    if (!name || !phone || !professionalId || !/^\d{4}-\d{2}-\d{2}$/.test(desiredDate)) {
      res.status(400).json({ error: 'Datos incompletos' })
      return
    }
    const professional = db.prepare('SELECT 1 FROM professionals WHERE id = ?').get(professionalId)
    if (!professional) {
      res.status(404).json({ error: 'Profesional inexistente' })
      return
    }
    const info = db
      .prepare(
        'INSERT INTO waitlist (patient_name, patient_phone, professional_id, desired_date, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(name, phone, professionalId, desiredDate, nowIso())
    audit(db, null, 'create', 'waitlist', Number(info.lastInsertRowid), { name, professionalId })
    res.status(201).json({ ok: true })
  })

  // ---------- Autenticación ----------

  app.post('/api/auth/login', (req, res) => {
    const body = req.body ?? {}
    const username = String(body.username ?? '').trim()
    const password = String(body.password ?? '')
    const key = `${req.ip}|${username}`
    if (loginLimiter.blocked(key)) {
      res.status(429).json({ error: 'Demasiados intentos, espere 15 minutos' })
      return
    }
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Row | undefined
    if (!user || !verifyPassword(password, user.password_hash)) {
      loginLimiter.fail(key)
      res.status(401).json({ error: 'Usuario o contraseña incorrectos' })
      return
    }
    loginLimiter.reset(key)
    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString()
    db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
      hashToken(token),
      user.id,
      nowIso(),
      expiresAt,
    )
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: SESSION_HOURS * 3600_000,
      path: '/',
    })
    res.cookie(CSRF_COOKIE, csrfToken(token), {
      httpOnly: false,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: SESSION_HOURS * 3600_000,
      path: '/',
    })
    audit(db, user.id, 'login', 'user', user.id)
    res.json({
      user: { id: user.id, username: user.username, mustChange: Boolean(user.must_change) },
    })
  })

  app.post('/api/auth/logout', (req, res) => {
    const token = cookieValue(req, SESSION_COOKIE)
    if (token) {
      const user = currentUser(req)
      if (user) {
        const header = String(req.headers['x-csrf-token'] ?? '')
        const cookie = cookieValue(req, CSRF_COOKIE)
        if (!header || !cookie || header !== cookie || header !== user.csrf) {
          res.status(403).json({ error: 'Token CSRF inválido' })
          return
        }
      }
      db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token))
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' })
    res.clearCookie(CSRF_COOKIE, { path: '/' })
    res.json({ ok: true })
  })

  app.get('/api/auth/me', (req, res) => {
    const user = currentUser(req)
    if (!user) {
      res.status(401).json({ error: 'No autenticado' })
      return
    }
    res.json({ id: user.id, username: user.username, mustChange: Boolean(user.mustChange) })
  })

  app.post('/api/auth/change-password', requireAdmin, (req, res) => {
    const user = (req as Request & { user: Row }).user
    const body = req.body ?? {}
    const current = String(body.currentPassword ?? '')
    const next = String(body.newPassword ?? '')
    const stored = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as Row
    if (!verifyPassword(current, stored.password_hash)) {
      res.status(401).json({ error: 'Contraseña actual incorrecta' })
      return
    }
    const problem = passwordProblem(next)
    if (problem) {
      res.status(400).json({ error: problem })
      return
    }
    db.prepare('UPDATE users SET password_hash = ?, must_change = 0 WHERE id = ?').run(
      hashPassword(next),
      user.id,
    )
    const token = cookieValue(req, SESSION_COOKIE)
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(
      user.id,
      token ? hashToken(token) : '',
    )
    audit(db, user.id, 'change_password', 'user', user.id)
    res.json({ ok: true })
  })

  // ---------- Administración ----------

  app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
    const date = String(req.query.date ?? today())
    const rows = db.prepare(`${APPOINTMENT_SELECT} WHERE a.date = ? ORDER BY a.start_time`).all(date) as Row[]
    const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<string, number>
    for (const row of rows) statusCounts[row.status]++

    const professionals = db
      .prepare(
        `SELECT p.id, p.name, c.name AS categoryName, l.name AS locationName
         FROM professionals p JOIN categories c ON c.id = p.category_id
         JOIN locations l ON l.id = p.location_id ORDER BY c.name, p.name`,
      )
      .all() as Row[]
    const weekday = weekdayISO(date)
    const occupancy = professionals.map((p) => {
      const blocks = db
        .prepare('SELECT start_time AS start, end_time AS end FROM schedules WHERE professional_id = ? AND weekday = ?')
        .all(p.id, weekday) as Row[]
      const capacity = blocks.reduce(
        (sum, b) => sum + (Number(b.end.slice(0, 2)) * 60 + Number(b.end.slice(3)) -
          (Number(b.start.slice(0, 2)) * 60 + Number(b.start.slice(3)))),
        0,
      )
      const booked = rows
        .filter((r) => r.professionalId === p.id && BLOCKING_STATUSES.includes(r.status))
        .reduce((sum, r) => sum + r.duration, 0)
      return {
        ...p,
        capacityMin: capacity,
        bookedMin: booked,
        occupancy: capacity > 0 ? Math.round((booked / capacity) * 100) : 0,
      }
    })

    const byCategory = db
      .prepare(
        `SELECT c.id, c.name, c.color, COUNT(*) AS total
         FROM appointments a JOIN professionals p ON p.id = a.professional_id
         JOIN categories c ON c.id = p.category_id
         WHERE a.date = ? AND a.status IN ('pendiente','confirmada','en_sala','atendida')
         GROUP BY c.id ORDER BY c.name`,
      )
      .all(date)

    const upcoming = db
      .prepare(
        `${APPOINTMENT_SELECT} WHERE a.date >= ? AND a.status IN ('pendiente','confirmada')
         ORDER BY a.date, a.start_time LIMIT 10`,
      )
      .all(today())

    const week = Array.from({ length: 7 }, (_, index) => {
      const day = addDaysISO(today(), index)
      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<string, number>
      const dayRows = db.prepare('SELECT status FROM appointments WHERE date = ?').all(day) as Row[]
      for (const row of dayRows) counts[row.status]++
      return { date: day, ...counts }
    })

    res.json({
      date,
      today: today(),
      statusCounts,
      total: rows.length,
      occupancy,
      byCategory,
      upcoming,
      week,
      appointments: rows,
    })
  })

  app.get('/api/admin/appointments', requireAdmin, (req, res) => {
    const filters: string[] = []
    const values: unknown[] = []
    const { date, status, professionalId, q } = req.query
    if (date) {
      filters.push('a.date = ?')
      values.push(String(date))
    }
    if (status) {
      filters.push('a.status = ?')
      values.push(String(status))
    }
    if (professionalId) {
      filters.push('a.professional_id = ?')
      values.push(Number(professionalId))
    }
    if (q) {
      filters.push('(a.patient_name LIKE ? OR a.patient_phone LIKE ? OR a.code LIKE ?)')
      const term = `%${String(q)}%`
      values.push(term, term, term)
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
    const limit = Math.min(Number(req.query.limit) || 200, 500)
    res.json(
      db
        .prepare(`${APPOINTMENT_SELECT} ${where} ORDER BY a.date DESC, a.start_time DESC LIMIT ?`)
        .all(...values, limit),
    )
  })

  app.post('/api/admin/appointments', requireAdmin, (req, res) => {
    const body = req.body ?? {}
    const user = (req as Request & { user: Row }).user
    const result = appointmentInsert(
      db,
      {
        professionalId: Number(body.professionalId),
        serviceId: Number(body.serviceId),
        date: String(body.date ?? ''),
        start: String(body.start ?? ''),
        patientName: String(body.patientName ?? ''),
        patientPhone: String(body.patientPhone ?? ''),
        notes: body.notes ? String(body.notes) : null,
        roomId: body.roomId ? Number(body.roomId) : undefined,
      },
      today(),
    )
    if ('error' in result) {
      res.status(409).json(result)
      return
    }
    const created = appointmentByCode(db, result.code)!
    audit(db, user.id, 'create', 'appointment', created.id, { code: created.code })
    res.status(201).json(created)
  })

  app.patch('/api/admin/appointments/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id)
    const existing = appointmentById(db, id)
    if (!existing) {
      res.status(404).json({ error: 'Turno inexistente' })
      return
    }
    const body = req.body ?? {}
    const user = (req as Request & { user: Row }).user
    const date = body.date ? String(body.date) : existing.date
    const start = body.start ? String(body.start) : existing.start
    const status = (body.status ?? existing.status) as AppointmentStatus
    if (!STATUSES.includes(status)) {
      res.status(400).json({ error: 'Estado inválido' })
      return
    }
    if (!isStatusDateCoherent(status, date, today())) {
      res.status(409).json({ error: 'El estado no corresponde a la fecha del turno' })
      return
    }
    const rescheduled = date !== existing.date || start !== existing.start
    if (rescheduled) {
      const validation = validateBooking(
        db,
        {
          professionalId: existing.professionalId,
          serviceId: existing.serviceId,
          date,
          start,
          patientName: existing.patientName,
          patientPhone: existing.patientPhone,
          roomId: body.roomId ? Number(body.roomId) : existing.roomId,
          excludeId: id,
        },
        today(),
      )
      if ('error' in validation) {
        res.status(409).json(validation)
        return
      }
    }
    const notes = body.notes !== undefined ? String(body.notes || '') || null : existing.notes
    const checkedInAt =
      status === 'en_sala' && !existing.checkedInAt ? nowIso() : existing.checkedInAt
    const attendedAt =
      status === 'atendida' && !existing.attendedAt ? nowIso() : existing.attendedAt
    db.prepare(
      `UPDATE appointments SET date = ?, start_time = ?, status = ?, notes = ?,
       checked_in_at = ?, attended_at = ?, room_id = ? WHERE id = ?`,
    ).run(
      date,
      start,
      status,
      notes,
      checkedInAt,
      attendedAt,
      body.roomId ? Number(body.roomId) : existing.roomId,
      id,
    )
    audit(db, user.id, rescheduled ? 'reschedule' : 'update', 'appointment', id, {
      status,
      date,
      start,
    })
    res.json(appointmentById(db, id))
  })

  app.get('/api/admin/waitlist', requireAdmin, (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT w.id, w.patient_name AS patientName, w.patient_phone AS patientPhone,
                  w.professional_id AS professionalId, p.name AS professionalName,
                  w.desired_date AS desiredDate, w.created_at AS createdAt
           FROM waitlist w JOIN professionals p ON p.id = w.professional_id
           ORDER BY w.desired_date, w.created_at`,
        )
        .all(),
    )
  })

  app.delete('/api/admin/waitlist/:id', requireAdmin, (req, res) => {
    const user = (req as Request & { user: Row }).user
    const info = db.prepare('DELETE FROM waitlist WHERE id = ?').run(Number(req.params.id))
    if (!info.changes) {
      res.status(404).json({ error: 'Entrada inexistente' })
      return
    }
    audit(db, user.id, 'delete', 'waitlist', Number(req.params.id))
    res.json({ ok: true })
  })

  app.get('/api/admin/audit', requireAdmin, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 300)
    res.json(
      db
        .prepare(
          `SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.detail,
                  a.created_at AS createdAt, u.username AS actor
           FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
           ORDER BY a.id DESC LIMIT ?`,
        )
        .all(limit),
    )
  })

  app.get('/api/admin/branding', requireAdmin, (_req, res) => {
    res.json(getBrand(db, brandDefaults))
  })

  app.put('/api/admin/branding', requireAdmin, (req, res) => {
    const body = req.body ?? {}
    const user = (req as Request & { user: Row }).user
    try {
      const brand = setBrand(
        db,
        {
          name: String(body.name ?? ''),
          info: String(body.info ?? ''),
          primary: String(body.primary ?? ''),
          secondary: String(body.secondary ?? ''),
          watermarkOpacity: Number(body.watermarkOpacity ?? 0),
        },
        brandDefaults,
      )
      audit(db, user.id, 'update', 'branding', null, {
        name: brand.name,
        primary: brand.primary,
        secondary: brand.secondary,
      })
      res.json(brand)
    } catch (error) {
      if (error instanceof BrandError) {
        res.status(error.status).json({ error: error.message })
        return
      }
      throw error
    }
  })

  app.put('/api/admin/branding/:kind', requireAdmin, (req, res) => {
    const kind = req.params.kind as BrandImageKind
    if (kind !== 'logo' && kind !== 'watermark') {
      res.status(404).json({ error: 'Tipo de imagen inexistente' })
      return
    }
    const user = (req as Request & { user: Row }).user
    try {
      const image = parseImageDataUrl(String((req.body ?? {}).dataUrl ?? ''))
      setBrandImage(db, kind, image)
      audit(db, user.id, 'update', 'branding', null, {
        image: kind,
        mime: image.mime,
        width: image.width,
        height: image.height,
      })
      res.json(getBrand(db, brandDefaults))
    } catch (error) {
      if (error instanceof BrandError) {
        res.status(error.status).json({ error: error.message })
        return
      }
      throw error
    }
  })

  app.delete('/api/admin/branding/:kind', requireAdmin, (req, res) => {
    const kind = req.params.kind as BrandImageKind
    if (kind !== 'logo' && kind !== 'watermark') {
      res.status(404).json({ error: 'Tipo de imagen inexistente' })
      return
    }
    const user = (req as Request & { user: Row }).user
    if (!deleteBrandImage(db, kind)) {
      res.status(404).json({ error: 'Imagen inexistente' })
      return
    }
    audit(db, user.id, 'delete', 'branding', null, { image: kind })
    res.json(getBrand(db, brandDefaults))
  })

  // CRUD simple de configuración, con auditoría.
  const cruds: Array<{ path: CrudPath; table: string; columns: Record<string, string> }> = [
    {
      path: 'locations',
      table: 'locations',
      columns: { name: 'name', address: 'address', phone: 'phone' },
    },
    { path: 'rooms', table: 'rooms', columns: { locationId: 'location_id', name: 'name' } },
    { path: 'categories', table: 'categories', columns: { name: 'name', color: 'color' } },
    {
      path: 'professionals',
      table: 'professionals',
      columns: { name: 'name', categoryId: 'category_id', locationId: 'location_id' },
    },
    {
      path: 'services',
      table: 'services',
      columns: { professionalId: 'professional_id', name: 'name', durationMin: 'duration_min' },
    },
    {
      path: 'schedules',
      table: 'schedules',
      columns: { professionalId: 'professional_id', weekday: 'weekday', start: 'start_time', end: 'end_time' },
    },
    {
      path: 'exceptions',
      table: 'schedule_exceptions',
      columns: {
        professionalId: 'professional_id',
        dateFrom: 'date_from',
        dateTo: 'date_to',
        type: 'type',
        reason: 'reason',
      },
    },
  ]

  for (const crud of cruds) {
    app.get(`/api/admin/${crud.path}`, requireAdmin, (_req, res) => {
      const select = Object.entries(crud.columns)
        .map(([camel, column]) => `${column} AS ${camel}`)
        .join(', ')
      res.json(db.prepare(`SELECT id, ${select} FROM ${crud.table} ORDER BY id`).all())
    })

    app.post(`/api/admin/${crud.path}`, requireAdmin, (req, res) => {
      const body = req.body ?? {}
      const user = (req as Request & { user: Row }).user
      try {
        const values = validateCrud(db, crud.path, body)
        const entries = Object.entries(crud.columns).filter(([camel]) => values[camel] !== undefined)
        if (!entries.length) {
          res.status(400).json({ error: 'Sin datos para guardar' })
          return
        }
        const info = db
          .prepare(
            `INSERT INTO ${crud.table} (${entries.map(([, column]) => column).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
          )
          .run(...entries.map(([camel]) => values[camel]))
        audit(db, user.id, 'create', crud.table, Number(info.lastInsertRowid))
        res.status(201).json({ id: Number(info.lastInsertRowid) })
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(error.status).json({ error: error.message })
          return
        }
        if (isConstraintError(error)) {
          res.status(409).json({ error: 'El registro entra en conflicto con datos existentes' })
          return
        }
        throw error
      }
    })

    app.patch(`/api/admin/${crud.path}/:id`, requireAdmin, (req, res) => {
      const id = Number(req.params.id)
      const existing = db.prepare(`SELECT * FROM ${crud.table} WHERE id = ?`).get(id) as Row | undefined
      if (!existing) {
        res.status(404).json({ error: 'Registro inexistente' })
        return
      }
      const body = req.body ?? {}
      const changed = Object.keys(crud.columns).some((camel) => body[camel] !== undefined)
      if (!changed) {
        res.status(400).json({ error: 'Sin cambios' })
        return
      }
      const merged = Object.fromEntries(
        Object.entries(crud.columns).map(([camel, column]) => [
          camel,
          body[camel] !== undefined ? body[camel] : existing[column],
        ]),
      )
      const user = (req as Request & { user: Row }).user
      try {
        const values = validateCrud(db, crud.path, merged, id)
        const entries = Object.entries(crud.columns).filter(([camel]) => values[camel] !== undefined)
        const info = db
          .prepare(
            `UPDATE ${crud.table} SET ${entries.map(([, column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
          )
          .run(...entries.map(([camel]) => values[camel]), id)
        if (!info.changes) {
          res.status(404).json({ error: 'Registro inexistente' })
          return
        }
        audit(db, user.id, 'update', crud.table, id)
        res.json({ ok: true })
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(error.status).json({ error: error.message })
          return
        }
        if (isConstraintError(error)) {
          res.status(409).json({ error: 'El registro entra en conflicto con datos existentes' })
          return
        }
        throw error
      }
    })

    app.delete(`/api/admin/${crud.path}/:id`, requireAdmin, (req, res) => {
      try {
        const info = db.prepare(`DELETE FROM ${crud.table} WHERE id = ?`).run(Number(req.params.id))
        if (!info.changes) {
          res.status(404).json({ error: 'Registro inexistente' })
          return
        }
        const user = (req as Request & { user: Row }).user
        audit(db, user.id, 'delete', crud.table, Number(req.params.id))
        res.json({ ok: true })
      } catch {
        res.status(409).json({ error: 'El registro tiene datos asociados' })
      }
    })
  }

  app.post('/api/demo/reset', (req, res) => {
    if (!options.demoMode) {
      res.status(404).json({ error: 'No disponible' })
      return
    }
    if (!options.adminToken || req.headers['x-admin-token'] !== options.adminToken) {
      res.status(403).json({ error: 'Token inválido' })
      return
    }
    seedDemo(db, today())
    setMeta(db, 'last_demo_reset', today())
    res.json({ ok: true })
  })

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get()
      res.json({ ok: true, demoMode: options.demoMode, date: today() })
    } catch {
      res.status(503).json({ ok: false, demoMode: options.demoMode, date: today() })
    }
  })

  // SPA: sirve el build si existe y devuelve index.html para rutas del cliente.
  if (options.distDir && existsSync(join(options.distDir, 'index.html'))) {
    app.use(express.static(options.distDir))
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(join(options.distDir!, 'index.html'))
    })
  }

  app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(error)
    res.status(500).json({ error: 'Error interno' })
  })

  return app
}
