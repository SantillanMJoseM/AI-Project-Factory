import { useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import type { AdminUser, Config } from '../types'
import { BrandLogo, DevSignature, ErrorBox, Field } from '../ui'

export function Login({ config, onLogin }: { config: Config; onLogin: (user: AdminUser) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const result = await api.post<{ user: AdminUser }>('/api/auth/login', { username, password })
      onLogin(result.user)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="card login-card">
        <a className="brand" href="#/">
          <BrandLogo brand={config.brand} />
          <span>
            <strong>{config.brand.name}</strong>
            <small>Panel del consultorio</small>
          </span>
        </a>
        <h1>Ingreso administrador</h1>
        <p className="muted">
          Gestioná turnos, profesionales, sedes y la agenda del consultorio.
        </p>
        <ErrorBox error={error} />
        <form className="stack" onSubmit={submit}>
          <Field label="Usuario">
            <input
              autoComplete="username"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </Field>
          <Field label="Contraseña">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>

        {config.demoMode && config.demoCredentials && (
          <div className="demo-credentials">
            <strong>Credenciales de demostración</strong>
            <p>
              Usuario: <code>{config.demoCredentials.username}</code>
            </p>
            <p>
              Contraseña: <code>{config.demoCredentials.password}</code>
            </p>
            <p className="muted small">
              Visibles solo en modo demo. Los datos se reinician todos los días.
            </p>
          </div>
        )}

        <a className="muted small" href="#/">← Volver al sitio público</a>
        <DevSignature version={config.version} commit={config.commit} className="login-signature" />
      </div>
    </div>
  )
}
