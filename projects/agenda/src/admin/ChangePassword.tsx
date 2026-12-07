import { useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import { ErrorBox, Field } from '../ui'

export function ChangePassword({
  forced = false,
  onDone,
  onLogout,
}: {
  forced?: boolean
  onDone?: () => void
  onLogout?: () => void
}) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (newPassword !== repeat) {
      setError('Las contraseñas nuevas no coinciden')
      return
    }
    setBusy(true)
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword })
      setDone(true)
      setCurrentPassword('')
      setNewPassword('')
      setRepeat('')
      onDone?.()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card narrow">
      <h2>{forced ? 'Cambio de contraseña obligatorio' : 'Cambiar contraseña'}</h2>
      {forced && (
        <p className="notice">
          Es el primer ingreso con la clave inicial. Elegí una contraseña nueva de al menos 10 caracteres.
        </p>
      )}
      <ErrorBox error={error} />
      {done && <p className="notice">Contraseña actualizada.</p>}
      <form className="stack" onSubmit={submit}>
        <Field label="Contraseña actual">
          <input
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </Field>
        <Field label="Contraseña nueva" hint="Mínimo 10 caracteres">
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </Field>
        <Field label="Repetir contraseña nueva">
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
          />
        </Field>
        <button className="button primary" type="submit" disabled={busy}>
          {busy ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
        {forced && onLogout && (
          <button className="button ghost" type="button" onClick={onLogout}>
            Cerrar sesión
          </button>
        )}
      </form>
    </div>
  )
}
