import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { buildDemoData } from './verticals/consultorios'
import { hashPassword } from './auth'
import type { AppointmentStatus } from '../src/shared/types'

export const DEMO_ADMIN = { username: 'admin', password: 'Demo1234!' }
export const SCHEMA_VERSION = 5

export type Db = Database.Database

export interface AppointmentRow {
  id: number
  code: string
  patient_name: string
  patient_phone: string
  professional_id: number
  service_id: number
  location_id: number
  room_id: number
  date: string
  start_time: string
  duration_min: number
  status: AppointmentStatus
  notes: string | null
  checked_in_at: string | null
  attended_at: string | null
  created_at: string
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563eb'
);

CREATE TABLE IF NOT EXISTS professionals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  location_id INTEGER NOT NULL REFERENCES locations(id)
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professional_id INTEGER NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 5 AND 240)
);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professional_id INTEGER NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedule_exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professional_id INTEGER REFERENCES professionals(id) ON DELETE CASCADE,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('feriado', 'licencia')),
  reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  professional_id INTEGER NOT NULL REFERENCES professionals(id),
  service_id INTEGER NOT NULL REFERENCES services(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_min INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendiente','confirmada','en_sala','atendida','ausente','cancelada')),
  notes TEXT,
  checked_in_at TEXT,
  attended_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date);
CREATE INDEX IF NOT EXISTS idx_appointments_professional ON appointments(professional_id, date);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  professional_id INTEGER NOT NULL REFERENCES professionals(id),
  desired_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL
);
`

interface Migration {
  version: number
  name: string
  up: (db: Db) => void
}

const MIGRATIONS: Migration[] = [
  {
    version: 4,
    name: 'índices de consulta y sesiones',
    up: (db) => {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
        CREATE INDEX IF NOT EXISTS idx_waitlist_date ON waitlist(desired_date);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
      `)
    },
  },
  {
    version: 5,
    name: 'imágenes institucionales',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS branding (
          key TEXT PRIMARY KEY CHECK (key IN ('logo', 'watermark')),
          mime TEXT NOT NULL,
          data BLOB NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    },
  },
]

function hasSchema(db: Db): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get(),
  )
}

function backupBeforeMigration(db: Db, path: string): string | null {
  if (path === ':memory:') return null
  const dir = join(dirname(path), 'backups')
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const target = join(dir, `agenda-pre-migration-${stamp}.db`)
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)
  return target
}

function migrate(db: Db, path: string, fromVersion: number, hadSchema: boolean): void {
  const pending = MIGRATIONS.filter((migration) => migration.version > fromVersion)
  if (pending.length === 0) return
  if (hadSchema) {
    const backup = backupBeforeMigration(db, path)
    if (backup) console.log(`[agenda] backup previo a migración: ${backup}`)
  }
  for (const migration of pending) {
    db.transaction(() => {
      migration.up(db)
      db.pragma(`user_version = ${migration.version}`)
      setMeta(db, 'schema_version', String(migration.version))
    })()
  }
}

export function openDb(path = process.env.DB_PATH || 'data/agenda.db'): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const hadSchema = hasSchema(db)
  db.exec(SCHEMA)
  const current = Number(db.pragma('user_version', { simple: true })) || 0
  const fromVersion = current === 0 ? 3 : current
  if (current === 0) {
    db.pragma('user_version = 3')
    setMeta(db, 'schema_version', '3')
  }
  migrate(db, path, fromVersion, hadSchema)
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso())
  return db
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function getMeta(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return row?.value ?? null
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  )
}

export function createAdmin(
  db: Db,
  username: string,
  password: string,
  mustChange: boolean,
): void {
  db.prepare(
    'INSERT INTO users (username, password_hash, must_change, created_at) VALUES (?, ?, ?, ?)',
  ).run(username, hashPassword(password), mustChange ? 1 : 0, nowIso())
}

/** Garantiza un administrador. En modo real la clave inicial viene del instalador. */
export function ensureAdmin(db: Db, mode: 'demo' | 'real', initialPassword?: string): void {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
  if (count > 0) return
  if (mode === 'demo') {
    createAdmin(db, DEMO_ADMIN.username, DEMO_ADMIN.password, false)
    return
  }
  const password = initialPassword || randomBytes(12).toString('base64url')
  if (!initialPassword) {
    console.log(`[agenda] contraseña temporal de admin: ${password}`)
    console.log('[agenda] cámbiela en el primer ingreso con npm run reset-admin si la perdió')
  }
  createAdmin(db, DEMO_ADMIN.username, password, true)
}

export function seedDemo(db: Db, todayISO: string): void {
  const data = buildDemoData(todayISO)
  const insert = db.transaction(() => {
    for (const table of [
      'appointments',
      'waitlist',
      'schedule_exceptions',
      'schedules',
      'services',
      'professionals',
      'rooms',
      'categories',
      'locations',
      'audit_log',
    ]) {
      db.prepare(`DELETE FROM ${table}`).run()
    }

    const location = db.prepare('INSERT INTO locations (id, name, address, phone) VALUES (?, ?, ?, ?)')
    for (const row of data.locations) location.run(row.id, row.name, row.address, row.phone)

    const room = db.prepare('INSERT INTO rooms (id, location_id, name) VALUES (?, ?, ?)')
    for (const row of data.rooms) room.run(row.id, row.locationId, row.name)

    const category = db.prepare('INSERT INTO categories (id, name, color) VALUES (?, ?, ?)')
    for (const row of data.categories) category.run(row.id, row.name, row.color)

    const professional = db.prepare(
      'INSERT INTO professionals (id, name, category_id, location_id) VALUES (?, ?, ?, ?)',
    )
    for (const row of data.professionals) {
      professional.run(row.id, row.name, row.categoryId, row.locationId)
    }

    const service = db.prepare(
      'INSERT INTO services (id, professional_id, name, duration_min) VALUES (?, ?, ?, ?)',
    )
    for (const row of data.services) {
      service.run(row.id, row.professionalId, row.name, row.durationMin)
    }

    const schedule = db.prepare(
      'INSERT INTO schedules (professional_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)',
    )
    for (const row of data.schedules) {
      schedule.run(row.professionalId, row.weekday, row.start, row.end)
    }

    const exception = db.prepare(
      'INSERT INTO schedule_exceptions (professional_id, date_from, date_to, type, reason) VALUES (?, ?, ?, ?, ?)',
    )
    for (const row of data.exceptions) {
      exception.run(row.professionalId, row.dateFrom, row.dateTo, row.type, row.reason)
    }

    const appointment = db.prepare(`
      INSERT INTO appointments
        (id, code, patient_name, patient_phone, professional_id, service_id, location_id,
         room_id, date, start_time, duration_min, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const row of data.appointments) {
      appointment.run(
        row.id,
        row.code,
        row.patientName,
        row.patientPhone,
        row.professionalId,
        row.serviceId,
        row.locationId,
        row.roomId,
        row.date,
        row.start,
        row.duration,
        row.status,
        row.notes,
        nowIso(),
      )
    }

    const wait = db.prepare(
      'INSERT INTO waitlist (patient_name, patient_phone, professional_id, desired_date, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    for (const row of data.waitlist) {
      wait.run(row.patientName, row.patientPhone, row.professionalId, row.desiredDate, nowIso())
    }

    setMeta(db, 'schema_version', String(SCHEMA_VERSION))
    setMeta(db, 'last_demo_reset', todayISO)
  })
  insert()
}

/** Reset perezoso: al cambiar el día en modo demo, se vuelve a sembrar. */
export function maybeResetDemo(db: Db, todayISO: string, demoMode: boolean): boolean {
  if (!demoMode) return false
  if (getMeta(db, 'last_demo_reset') === todayISO) return false
  seedDemo(db, todayISO)
  return true
}
