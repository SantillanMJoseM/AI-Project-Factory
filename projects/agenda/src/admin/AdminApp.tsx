import { useEffect, useState } from 'react'
import { api } from '../api'
import type { AdminUser, Config } from '../types'
import { Loading } from '../ui'
import { Agenda } from './Agenda'
import { Appointments } from './Appointments'
import { ChangePassword } from './ChangePassword'
import { Dashboard } from './Dashboard'
import { Login } from './Login'
import { Settings } from './Settings'
import { Audit, Waitlist } from './WaitlistAudit'

type Tab = 'panel' | 'agenda' | 'turnos' | 'config' | 'espera' | 'auditoria'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'panel', label: 'Panel' },
  { key: 'agenda', label: 'Agenda' },
  { key: 'turnos', label: 'Turnos' },
  { key: 'config', label: 'Configuración' },
  { key: 'espera', label: 'Lista de espera' },
  { key: 'auditoria', label: 'Auditoría' },
]

export function AdminApp({ config }: { config: Config }) {
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('panel')

  useEffect(() => {
    api
      .get<AdminUser>('/api/auth/me')
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  async function logout() {
    try {
      await api.post('/api/auth/logout')
    } finally {
      setUser(null)
      setTab('panel')
    }
  }

  if (user === undefined) return <div className="login-page"><Loading /></div>
  if (user === null) return <Login config={config} onLogin={setUser} />
  if (user.mustChange) {
    return (
      <div className="login-page">
        <ChangePassword
          forced
          onDone={() => setUser({ ...user, mustChange: false })}
          onLogout={logout}
        />
      </div>
    )
  }

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">＋</span>
          <span>
            <strong>{config.vertical.name}</strong>
            <small>Panel del consultorio</small>
          </span>
        </a>
        <nav className="tabs" aria-label="Secciones del panel">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={tab === item.key ? 'active' : ''}
              aria-current={tab === item.key ? 'page' : undefined}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <p className="muted small">Sesión: {user.username}</p>
          <a className="button ghost small" href="#/">Ver sitio público</a>
          <button className="button ghost small" type="button" onClick={logout}>Cerrar sesión</button>
        </div>
      </aside>

      <main className="admin-main">
        {tab === 'panel' && <Dashboard timezone={config.timezone} />}
        {tab === 'agenda' && <Agenda timezone={config.timezone} />}
        {tab === 'turnos' && <Appointments timezone={config.timezone} />}
        {tab === 'config' && <Settings />}
        {tab === 'espera' && <Waitlist />}
        {tab === 'auditoria' && <Audit />}
        {tab === 'config' && <ChangePassword />}
      </main>
    </div>
  )
}
