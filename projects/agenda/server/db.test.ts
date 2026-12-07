import { describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb, SCHEMA_VERSION } from './db'

describe('migraciones', () => {
  it('crea el esquema actual, los índices y la tabla de branding', () => {
    const db = openDb(':memory:')
    try {
      expect(Number(db.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION)
      const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>)
        .map((row) => row.name)
      expect(tables).toContain('branding')
      const indexes = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>)
        .map((row) => row.name)
      expect(indexes).toContain('idx_appointments_status')
      expect(indexes).toContain('idx_waitlist_date')
      expect(indexes).toContain('idx_sessions_expires')
    } finally {
      db.close()
    }
  })

  it('genera un backup antes de migrar una base existente', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agenda-mig-'))
    try {
      const file = join(dir, 'agenda.db')
      const first = openDb(file)
      first.pragma('user_version = 0')
      first.close()

      const second = openDb(file)
      expect(Number(second.pragma('user_version', { simple: true }))).toBe(SCHEMA_VERSION)
      second.close()

      const backups = readdirSync(join(dir, 'backups'))
      expect(backups.some((name) => name.startsWith('agenda-pre-migration-'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
