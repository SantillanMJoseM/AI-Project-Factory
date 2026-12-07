import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { openDb } from './db'

const target =
  process.argv[2] ||
  `data/backups/agenda-${new Date().toISOString().replace(/[:.]/g, '-')}.db`

mkdirSync(dirname(target), { recursive: true })
const db = openDb(process.env.DB_PATH || 'data/agenda.db')

db.backup(target)
  .then(() => {
    console.log(`[agenda] copia de seguridad: ${target}`)
    db.close()
  })
  .catch((error: Error) => {
    console.error(`[agenda] no se pudo respaldar: ${error.message}`)
    db.close()
    process.exit(1)
  })
