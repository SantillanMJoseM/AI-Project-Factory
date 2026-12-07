import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { createApp } from './app'
import { ensureAdmin, maybeResetDemo, openDb } from './db'
import { formatDateISO } from '../src/shared/logic'

const timezone = process.env.TZ_NAME || 'America/Argentina/Cordoba'
const today = () => formatDateISO(new Date(), timezone)
const demoMode = process.env.DEMO_MODE === '1'
const db = openDb(process.env.DB_PATH || 'data/agenda.db')

maybeResetDemo(db, today(), demoMode)

let initialPassword: string | undefined
const passwordFile = process.env.ADMIN_PASSWORD_FILE
if (passwordFile && existsSync(passwordFile)) {
  initialPassword = readFileSync(passwordFile, 'utf8').trim()
  unlinkSync(passwordFile)
}
ensureAdmin(db, demoMode ? 'demo' : 'real', initialPassword)

const allowedHosts = (process.env.ALLOWED_HOSTS || '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

const app = createApp(db, {
  demoMode,
  allowedHosts,
  adminToken: process.env.ADMIN_TOKEN,
  timezone,
  distDir: 'dist',
  trustProxy: process.env.TRUST_PROXY,
  version: process.env.APP_VERSION,
  commit: process.env.GIT_COMMIT,
})

const port = Number(process.env.PORT || 8080)
app.listen(port, '0.0.0.0', () => {
  console.log(`[agenda] escuchando en http://0.0.0.0:${port} (${demoMode ? 'demo' : 'real'})`)
  console.log(`[agenda] versión: ${process.env.APP_VERSION || 'dev'} · commit: ${process.env.GIT_COMMIT || 'local'}`)
  console.log(`[agenda] hosts permitidos: ${allowedHosts.join(', ') || 'todos'}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    db.close()
    process.exit(0)
  })
}
