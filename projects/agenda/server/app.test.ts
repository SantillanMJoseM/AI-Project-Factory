import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { request as httpRequest } from 'node:http'
import { createApp, isAllowedHost } from './app'
import { hashToken } from './auth'
import { ensureAdmin, maybeResetDemo, openDb, setMeta, type Db } from './db'
import { seedDemo } from './db'

const TODAY = '2026-12-07'
const PNG_16 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAuSURBVDiNY+QrmfCfgQLARInmwWEAC7rAx+58vBr4SydS1wWjBgwGAxhH8wIDAIexB0PhWFJnAAAAAElFTkSuQmCC'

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
  const setCookies = response.headers.getSetCookie()
  const cookie = setCookies.map((value) => value.split(';')[0]).join('; ')
  const csrf =
    setCookies
      .find((value) => value.startsWith('agenda_csrf='))
      ?.split(';')[0]
      ?.split('=')[1] ?? ''
  return { response, cookie, csrf }
}

async function adminRequest(method: string, path: string, body?: unknown) {
  const { cookie, csrf } = await login()
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      cookie,
      'x-csrf-token': csrf,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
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
    expect(created.code).toMatch(/^TUR-[A-Z2-9]{10}$/)

    const duplicate = await book({ start })
    expect(duplicate.status).toBe(409)

    const masked = await fetch(`${base}/api/public/appointments/${created.code}`)
    expect(masked.status).toBe(200)
    const maskedBody = (await masked.json()) as any
    expect(maskedBody.patientName).toBe('Paciente P.')
    expect(maskedBody.patientPhone).toBe('')

    const lookup = await fetch(`${base}/api/public/appointments/lookup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: created.code, phone: '9999' }),
    })
    expect(lookup.status).toBe(200)
    expect(((await lookup.json()) as any).patientName).toBe('Paciente Prueba')
  })

  it('does not reveal a turno with a wrong phone suffix', async () => {
    const created = (await (await book({ start: '10:00' })).json()) as any
    const wrong = await fetch(`${base}/api/public/appointments/lookup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: created.code, phone: '0000' }),
    })
    expect(wrong.status).toBe(404)
    const cancel = await fetch(`${base}/api/public/appointments/${created.code}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '0000' }),
    })
    expect(cancel.status).toBe(404)
  })

  it('finds upcoming appointments by the full phone without exposing the phone', async () => {
    const created = (await (await book({ start: '10:00', patientPhone: '3515559999' })).json()) as any
    const response = await fetch(`${base}/api/public/appointments/by-phone`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '351 555 9999' }),
    })
    expect(response.status).toBe(200)
    const rows = (await response.json()) as any[]
    const match = rows.find((row) => row.code === created.code)
    expect(match).toBeTruthy()
    expect(match.patientPhone).toBe('')
    expect(match.patientName).toBe('Paciente P.')
  })

  it('returns an empty list for an unknown complete phone and rejects incomplete phones', async () => {
    const unknown = await fetch(`${base}/api/public/appointments/by-phone`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '3515550000' }),
    })
    expect(unknown.status).toBe(200)
    expect(await unknown.json()).toEqual([])

    for (const phone of ['123', '4067129', '385406712', '38540671290']) {
      const incomplete = await fetch(`${base}/api/public/appointments/by-phone`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone }),
      })
      expect(incomplete.status, phone).toBe(400)
    }
  })

  it('finds an Argentine phone stored as +54 from national and formatted input', async () => {
    const created = (await (await book({ start: '10:00', patientPhone: '+543854067129' })).json()) as any
    const lookup = async (phone: string) => {
      const response = await fetch(`${base}/api/public/appointments/by-phone`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone }),
      })
      expect(response.status).toBe(200)
      return (await response.json()) as any[]
    }

    for (const phone of ['3854067129', '+543854067129', '+54 385 406 7129', '385-406-7129', '0385 406 7129', '0054 385 406 7129']) {
      const rows = await lookup(phone)
      expect(rows.some((row) => row.code === created.code), phone).toBe(true)
    }

    const different = await lookup('3854067000')
    expect(different.some((row) => row.code === created.code)).toBe(false)

    for (const phone of ['4067129', '385406712', '38540671290']) {
      const response = await fetch(`${base}/api/public/appointments/by-phone`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone }),
      })
      expect(response.status, phone).toBe(400)
    }

    const empty = await fetch(`${base}/api/public/appointments/by-phone`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '' }),
    })
    expect(empty.status).toBe(400)
  })

  it('cancels a booking and frees the slot', async () => {
    const { body } = await availability(1, 1, '2026-12-08')
    const start = body.slots[0]
    const created = (await (await book({ start })).json()) as any
    const cancelled = await fetch(`${base}/api/public/appointments/${created.code}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '9999' }),
    })
    expect(cancelled.status).toBe(200)
    const after = await availability(1, 1, '2026-12-08')
    expect(after.body.slots).toContain(start)
  })

  it('rejects a slot outside the professional schedule', async () => {
    const response = await book({ professionalId: 3, serviceId: 5, start: '09:00' })
    expect(response.status).toBe(409)
  })

  it('allows only one of two simultaneous bookings for the same slot', async () => {
    const { body } = await availability(1, 1, '2026-12-08')
    const start = body.slots[0]
    const responses = await Promise.all([book({ start }), book({ start })])
    const statuses = responses.map((response) => response.status).sort()
    expect(statuses).toEqual([201, 409])
  })

  it('rejects incomplete patient data', async () => {
    const response = await book({ patientName: '', patientPhone: '' })
    expect(response.status).toBe(409)
  })

  it('registers a waitlist request and exposes it to the admin', async () => {
    const response = await fetch(`${base}/api/public/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        patientName: 'Paciente Espera',
        patientPhone: '555-0001',
        professionalId: 1,
        desiredDate: '2026-12-08',
      }),
    })
    expect(response.status).toBe(201)
    const admin = await adminRequest('GET', '/api/admin/waitlist')
    expect(admin.status).toBe(200)
    const rows = (await admin.json()) as any[]
    expect(rows.some((row) => row.patientName === 'Paciente Espera')).toBe(true)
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
    const raw = cookie.match(/agenda_session=([^;]+)/)?.[1] ?? ''
    const stored = db.prepare('SELECT token FROM sessions').get() as { token: string }
    expect(stored.token).toBe(hashToken(raw))
    expect(stored.token).not.toBe(raw)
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

  it('rejects admin mutations without a CSRF token', async () => {
    const { cookie } = await login()
    const response = await fetch(`${base}/api/admin/schedules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ professionalId: 5, weekday: 1, start: '09:00', end: '10:00' }),
    })
    expect(response.status).toBe(403)
  })

  it('rejects admin mutations with a wrong CSRF token', async () => {
    const { cookie } = await login()
    const response = await fetch(`${base}/api/admin/schedules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': 'incorrecto' },
      body: JSON.stringify({ professionalId: 5, weekday: 1, start: '09:00', end: '10:00' }),
    })
    expect(response.status).toBe(403)
  })

  it('accepts admin mutations with the CSRF token', async () => {
    const { cookie, csrf } = await login()
    const response = await fetch(`${base}/api/admin/schedules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf },
      body: JSON.stringify({ professionalId: 5, weekday: 1, start: '09:00', end: '10:00' }),
    })
    expect(response.status).toBe(201)
  })

  it('rejects logout without CSRF and accepts it with the token', async () => {
    const { cookie, csrf } = await login()
    const without = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    })
    expect(without.status).toBe(403)

    const withToken = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf },
    })
    expect(withToken.status).toBe(200)

    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie } })
    expect(me.status).toBe(401)
  })

  it('forces the password change before serving admin data', async () => {
    db.prepare('UPDATE users SET must_change = 1').run()
    const { response, cookie, csrf } = await login()
    expect(response.status).toBe(200)
    const blocked = await fetch(`${base}/api/admin/dashboard`, { headers: { cookie } })
    expect(blocked.status).toBe(403)

    const changed = await fetch(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf },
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
    expect(body.version).toBe('dev')
    expect(body.commit).toBe('local')
    expect(body.brand.name).toBe('Agenda Consultorios')
  })

  it('exposes the release, commit and brand supplied by the app', async () => {
    const versionApp = createApp(db, {
      demoMode: false,
      allowedHosts: [],
      timezone: 'America/Argentina/Cordoba',
      today: () => TODAY,
      version: '0.2.0',
      commit: 'abc1234',
    })
    const versionServer = versionApp.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => versionServer.once('listening', resolve))
    try {
      const port = (versionServer.address() as AddressInfo).port
      const body = (await (await fetch(`http://127.0.0.1:${port}/api/config`)).json()) as any
      expect(body.version).toBe('0.2.0')
      expect(body.commit).toBe('abc1234')
    } finally {
      await new Promise<void>((resolve) => versionServer.close(() => resolve()))
    }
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

  it('uses the raw Host header, not X-Forwarded-Host', async () => {
    const app = createApp(db, {
      demoMode: false,
      allowedHosts: ['agenda.jscompany.com.ar'],
      timezone: 'America/Argentina/Cordoba',
      today: () => TODAY,
      trustProxy: 'false',
    })
    const server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => server.once('listening', resolve))
    const port = (server.address() as AddressInfo).port
    const status = (headers: Record<string, string>) =>
      new Promise<number>((resolve, reject) => {
        const req = httpRequest(
          { host: '127.0.0.1', port, path: '/api/config', headers },
          (res) => {
            res.resume()
            resolve(res.statusCode ?? 0)
          },
        )
        req.on('error', reject)
        req.end()
      })
    try {
      expect(await status({ host: 'evil.example', 'x-forwarded-host': 'agenda.jscompany.com.ar' })).toBe(400)
      expect(await status({ host: 'agenda.jscompany.com.ar' })).toBe(200)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('public lookup protection', () => {
  it('rate limits repeated public reads', async () => {
    for (let i = 0; i < 60; i++) {
      await fetch(`${base}/api/public/appointments/TUR-AAAAAAAAAA`)
    }
    const blocked = await fetch(`${base}/api/public/appointments/TUR-AAAAAAAAAA`)
    expect(blocked.status).toBe(429)
  })

  it('does not let X-Forwarded-For reset the login limit', async () => {
    for (let i = 0; i < 5; i++) {
      const response = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${i}` },
        body: JSON.stringify({ username: 'admin', password: 'incorrecta' }),
      })
      expect(response.status).toBe(401)
    }
    const sixth = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
      body: JSON.stringify({ username: 'admin', password: 'incorrecta' }),
    })
    expect(sixth.status).toBe(429)
  })
})

describe('admin validation', () => {
  it('rejects malformed and reversed schedules with 400', async () => {
    const malformed = await adminRequest('POST', '/api/admin/schedules', {
      professionalId: 1,
      weekday: 1,
      start: '9:00',
      end: '10:00',
    })
    expect(malformed.status).toBe(400)
    const reversed = await adminRequest('POST', '/api/admin/schedules', {
      professionalId: 1,
      weekday: 1,
      start: '11:00',
      end: '10:00',
    })
    expect(reversed.status).toBe(400)
  })

  it('rejects overlapping schedules with 409', async () => {
    const overlap = await adminRequest('POST', '/api/admin/schedules', {
      professionalId: 1,
      weekday: 1,
      start: '10:00',
      end: '11:00',
    })
    expect(overlap.status).toBe(409)
  })

  it('rejects invalid service durations with 400 instead of 500', async () => {
    const created = await adminRequest('POST', '/api/admin/services', {
      professionalId: 1,
      name: 'Práctica inválida',
      durationMin: 0,
    })
    expect(created.status).toBe(400)
    const patched = await adminRequest('PATCH', '/api/admin/services/1', { durationMin: 0 })
    expect(patched.status).toBe(400)
  })
})

describe('institutional branding', () => {
  it('persists identity, serves the logo and exposes it in config', async () => {
    const updated = await adminRequest('PUT', '/api/admin/branding', {
      name: 'Consultorios San Martín',
      info: 'Av. San Martín 123 · Tel. 555-0100',
      primary: '#0e7490',
      secondary: '#a6532f',
      watermarkOpacity: 12,
    })
    expect(updated.status).toBe(200)
    const brand = (await updated.json()) as any
    expect(brand.name).toBe('Consultorios San Martín')
    expect(brand.watermarkOpacity).toBe(12)

    const logo = await adminRequest('PUT', '/api/admin/branding/logo', { dataUrl: PNG_16 })
    expect(logo.status).toBe(200)
    expect(((await logo.json()) as any).hasLogo).toBe(true)

    const image = await fetch(`${base}/api/public/branding/logo`)
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toContain('image/png')

    const config = (await (await fetch(`${base}/api/config`)).json()) as any
    expect(config.brand.name).toBe('Consultorios San Martín')
    expect(config.brand.hasLogo).toBe(true)

    const removed = await adminRequest('DELETE', '/api/admin/branding/logo')
    expect(removed.status).toBe(200)
    expect(((await removed.json()) as any).hasLogo).toBe(false)
  })

  it('rejects low-contrast colors and unsupported images', async () => {
    const contrast = await adminRequest('PUT', '/api/admin/branding', {
      name: 'Consultorio',
      info: '',
      primary: '#ffffff',
      secondary: '#a6532f',
      watermarkOpacity: 8,
    })
    expect(contrast.status).toBe(400)

    const svg = await adminRequest('PUT', '/api/admin/branding/watermark', {
      dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
    })
    expect(svg.status).toBe(400)
  })
})

describe('health', () => {
  it('returns 503 when the database is unavailable', async () => {
    const broken = openDb(':memory:')
    const app = createApp(broken, {
      demoMode: false,
      allowedHosts: [],
      timezone: 'America/Argentina/Cordoba',
      today: () => TODAY,
    })
    const server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => server.once('listening', resolve))
    const port = (server.address() as AddressInfo).port
    broken.close()
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`)
      expect(response.status).toBe(503)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('sends basic security headers', async () => {
    const response = await fetch(`${base}/api/health`)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  })
})
