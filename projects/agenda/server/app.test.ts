import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createApp, isAllowedHost } from './app'
import { ensureAdmin, maybeResetDemo, openDb, setMeta, type Db } from './db'
import { seedDemo } from './db'

const TODAY = '2026-12-07'

let db: Db
let server: Server
let base: string

beforeEach(async () => {
  db = openDb(':memory:')
  seedDemo(db, TODAY)
  ensureAdmin(db, 'demo')
  const app = createApp(db, {
    demoMode: false,
    allowedHosts: [],
    timezone: 'America/Argentina/Cordoba',
    today: () => TODAY,
  })
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve)
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  db.close()
})

async function availability(professionalId: number, serviceId: number, date: string) {
  const response = await fetch(
    `${base}/api/public/availability?professionalId=${professionalId}&serviceId=${serviceId}&date=${date}`,
  )
  return { status: response.status, body: (await response.json()) as any }
}

async function book(overrides: Record<string, unknown> = {}) {
  return fetch(`${base}/api/public/appointments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      professionalId: 1,
      serviceId: 1,
      date: '2026-12-08',
      start: '10:00',
      patientName: 'Paciente Prueba',
      patientPhone: '555-9999',
      ...overrides,
    }),
  })
}

async function login(password = 'Demo1234!') {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  })
  const cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? ''
  return { response, cookie }
}

describe('public booking', () => {
  it('lists free slots and excludes seeded appointments', async () => {
    const { status, body } = await availability(1, 1, '2026-12-08')
    expect(status).toBe(200)
    expect(body.slots.length).toBeGreaterThan(0)
    expect(body.slots).not.toContain('09:00')
  })

  it('books a free slot and rejects the duplicate', async () => {
    const { body } = await availability(1, 1, '2026-12-08')
    const start = body.slots[0]
    const first = await book({ start })
    expect(first.status).toBe(201)
    const created = (await first.json()) as any
    expect(created.code).toMatch(/^TUR-/)

    const duplicate = await book({ start })
    expect(duplicate.status).toBe(409)

    const lookup = await fetch(`${base}/api/public/appointments/${created.code}`)
    expect(lookup.status).toBe(200)
    expect(((await lookup.json()) as any).patientName).toBe('Paciente Prueba')
  })

  it('cancels a booking and frees the slot', async () => {
    const { body } = await availability(1, 1, '2026-12-08')
    const start = body.slots[0]
    const created = (await (await book({ start })).json()) as any
    const cancelled = await fetch(`${base}/api/public/appointments/${created.code}/cancel`, {
      method: 'POST',
    })
    expect(cancelled.status).toBe(200)
    const after = await availability(1, 1, '2026-12-08')
    expect(after.body.slots).toContain(start)
  })

  it('rejects a slot outside the professional schedule', async () => {
    const response = await book({ professionalId: 3, serviceId: 5, start: '09:00' })
    expect(response.status).toBe(409)
  })
})

describe('admin auth', () => {
  it('requires a session for admin routes', async () => {
    const response = await fetch(`${base}/api/admin/dashboard`)
    expect(response.status).toBe(401)
  })

  it('logs in and returns the dashboard', async () => {
    const { response, cookie } = await login()
    expect(response.status).toBe(200)
    expect(cookie).toContain('agenda_session=')
    const dashboard = await fetch(`${base}/api/admin/dashboard`, { headers: { cookie } })
    expect(dashboard.status).toBe(200)
    const body = (await dashboard.json()) as any
    expect(body.total).toBe(3)
    expect(body.occupancy).toHaveLength(5)
  })

  it('blocks after five failed attempts', async () => {
    for (let i = 0; i < 5; i++) {
      const { response } = await login('incorrecta')
      expect(response.status).toBe(401)
    }
    const { response } = await login('incorrecta')
    expect(response.status).toBe(429)
  })

  it('forces the password change before serving admin data', async () => {
    db.prepare('UPDATE users SET must_change = 1').run()
    const { response, cookie } = await login()
    expect(response.status).toBe(200)
    const blocked = await fetch(`${base}/api/admin/dashboard`, { headers: { cookie } })
    expect(blocked.status).toBe(403)

    const changed = await fetch(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ currentPassword: 'Demo1234!', newPassword: 'NuevaClave123!' }),
    })
    expect(changed.status).toBe(200)
    const allowed = await fetch(`${base}/api/admin/dashboard`, { headers: { cookie } })
    expect(allowed.status).toBe(200)
  })
})

describe('demo reset', () => {
  it('reseeds when the day changes', () => {
    setMeta(db, 'last_demo_reset', '2026-12-06')
    expect(maybeResetDemo(db, TODAY, true)).toBe(true)
    const count = (db.prepare('SELECT COUNT(*) AS n FROM appointments').get() as { n: number }).n
    expect(count).toBe(32)
  })
})

describe('config', () => {
  it('hides demo credentials in real mode', async () => {
    const response = await fetch(`${base}/api/config`)
    const body = (await response.json()) as any
    expect(body.demoCredentials).toBeNull()
  })

  it('shows demo credentials only in demo mode', async () => {
    const demoApp = createApp(db, {
      demoMode: true,
      allowedHosts: [],
      timezone: 'America/Argentina/Cordoba',
      today: () => TODAY,
    })
    const demoServer = demoApp.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => demoServer.once('listening', resolve))
    try {
      const port = (demoServer.address() as AddressInfo).port
      const body = (await (await fetch(`http://127.0.0.1:${port}/api/config`)).json()) as any
      expect(body.demoMode).toBe(true)
      expect(body.demoCredentials).toEqual({ username: 'admin', password: 'Demo1234!' })
    } finally {
      await new Promise<void>((resolve) => demoServer.close(() => resolve()))
    }
  })
})

describe('host allowlist', () => {
  it('accepts configured hosts and rejects others', () => {
    expect(isAllowedHost('agenda.jscompany.com.ar', ['agenda.jscompany.com.ar'])).toBe(true)
    expect(isAllowedHost('agenda.jscompany.com.ar:443', ['agenda.jscompany.com.ar'])).toBe(true)
    expect(isAllowedHost('evil.example', ['agenda.jscompany.com.ar'])).toBe(false)
    expect(isAllowedHost('anything', [])).toBe(true)
  })
})
