import { randomBytes } from 'node:crypto'
import { openDb } from './db'
import { hashPassword } from './auth'

const db = openDb(process.env.DB_PATH || 'data/agenda.db')
const user = db.prepare('SELECT id, username FROM users ORDER BY id LIMIT 1').get() as
  | { id: number; username: string }
  | undefined

if (!user) {
  console.error('[agenda] no hay usuarios: inicie la aplicación primero')
  process.exit(1)
}

const password = randomBytes(9).toString('base64url')
db.prepare('UPDATE users SET password_hash = ?, must_change = 1 WHERE id = ?').run(
  hashPassword(password),
  user.id,
)
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)

console.log(`[agenda] contraseña temporal para "${user.username}": ${password}`)
console.log('[agenda] se pedirá cambiarla en el primer ingreso')
db.close()
