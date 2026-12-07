import { useEffect, useState } from 'react'
import {
  CalendarDays,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Palette,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { api } from '../api'
import type { AdminUser, Config } from '../types'
import { BrandLogo, DevSignature, Loading } from '../ui'
import { Agenda } from './Agenda'
import { Appointments } from './Appointments'
import { ChangePassword } from './ChangePassword'
import { Dashboard } from './Dashboard'
import { InstitutionalIdentity } from './InstitutionalIdentity'
import { Login } from './Login'
import { Settings as SettingsPanel } from './Settings'
import { Audit, Waitlist } from './WaitlistAudit'

type Tab = 'panel' | 'agenda' | 'turnos' | 'config' | 'identidad' | 'espera' | 'auditoria' | 'seguridad'

const TABS: Array<{ key: Tab; label: string; Icon: typeof LayoutDashboard }> = [
  { key: 'panel', label: 'Panel', Icon: LayoutDashboard },
  { key: 'agenda', label: 'Agenda', Icon: CalendarDays },
  { key: 'turnos', label: 'Turnos', Icon: ClipboardList },
  { key: 'config', label: 'Configuración', Icon: Settings },
  { key: 'identidad', label: 'Identidad', Icon: Palette },
  { key: 'espera', label: 'Lista de espera', Icon: Users },
  { key: 'auditoria', label: 'Auditoría', Icon: ClipboardList },
  { key: 'seguridad', label: 'Seguridad', Icon: ShieldCheck },
]

export function AdminApp({
  config,
  onConfigChanged,
}: {
  config: Config
  onConfigChanged: () => Promise<void>
}) {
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
          <BrandLogo brand={config.brand} />
          <span>
            <strong>{config.brand.name}</strong>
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
              <item.Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <p className="muted small">Sesión: {user.username}</p>
          <a className="button ghost small" href="#/">
            <ExternalLink size={16} aria-hidden="true" />
            Ver sitio público
          </a>
          <button className="button ghost small" type="button" onClick={logout}>
            <LogOut size={16} aria-hidden="true" />
            Cerrar sesión
          </button>
          <DevSignature version={config.version} commit={config.commit} className="admin-signature" />
        </div>
      </aside>

      <main className="admin-main">
        {tab === 'panel' && <Dashboard timezone={config.timezone} />}
        {tab === 'agenda' && <Agenda timezone={config.timezone} />}
        {tab === 'turnos' && <Appointments timezone={config.timezone} />}
        {tab === 'config' && <SettingsPanel />}
        {tab === 'identidad' && <InstitutionalIdentity config={config} onSaved={onConfigChanged} />}
        {tab === 'espera' && <Waitlist />}
        {tab === 'auditoria' && <Audit />}
        {tab === 'seguridad' && <ChangePassword />}
      </main>
    </div>
  )
}
