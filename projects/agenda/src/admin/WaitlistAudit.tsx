import { useEffect, useState } from 'react'
import { ApiError, api } from '../api'
import type { AuditEntry, WaitlistEntry } from '../types'
import { ErrorBox, Loading, formatDateShort } from '../ui'

export function Waitlist() {
  const [rows, setRows] = useState<WaitlistEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  function load() {
    api.get<WaitlistEntry[]>('/api/admin/waitlist').then(setRows).catch((err: Error) => setError(err.message))
  }

  useEffect(load, [])

  async function remove(id: number) {
    if (!window.confirm('¿Quitar esta solicitud de la lista de espera?')) return
    try {
      await api.delete(`/api/admin/waitlist/${id}`)
      load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo quitar')
    }
  }

  return (
    <div className="stack">
      <div>
        <h1>Lista de espera</h1>
        <p className="muted">Pacientes que pidieron un turno sin disponibilidad. Contactalos cuando se libere un horario.</p>
      </div>
      <ErrorBox error={error} />
      {!rows ? (
        <Loading />
      ) : (
        <div className="card table-card">
          <table>
            <thead>
              <tr>
                <th>Paciente</th>
                <th>Teléfono</th>
                <th>Profesional</th>
                <th>Fecha deseada</th>
                <th>Solicitado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.patientName}</td>
                  <td>{entry.patientPhone}</td>
                  <td>{entry.professionalName}</td>
                  <td>{formatDateShort(entry.desiredDate)}</td>
                  <td>{new Date(entry.createdAt).toLocaleDateString('es-AR')}</td>
                  <td>
                    <button className="button small danger" type="button" onClick={() => remove(entry.id)}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="muted">No hay solicitudes pendientes.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function Audit() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get<AuditEntry[]>('/api/admin/audit?limit=200').then(setRows).catch((err: Error) => setError(err.message))
  }, [])

  return (
    <div className="stack">
      <div>
        <h1>Auditoría</h1>
        <p className="muted">Últimas acciones sobre turnos y configuración.</p>
      </div>
      <ErrorBox error={error} />
      {!rows ? (
        <Loading />
      ) : (
        <div className="card table-card">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Actor</th>
                <th>Acción</th>
                <th>Entidad</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.createdAt).toLocaleString('es-AR')}</td>
                  <td>{entry.actor ?? 'público'}</td>
                  <td>{entry.action}</td>
                  <td>{entry.entity}{entry.entityId ? ` #${entry.entityId}` : ''}</td>
                  <td className="muted small">{entry.detail ?? '—'}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="muted">Sin movimientos registrados.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
