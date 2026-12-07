import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import type { Appointment, Professional } from '../types'
import { ErrorBox, Loading, StatusBadge, dateInTz, formatDateLong } from '../ui'
import { AppointmentDetail } from './AppointmentDetail'

export function Agenda({ timezone }: { timezone: string }) {
  const [date, setDate] = useState(dateInTz(timezone))
  const [professionalId, setProfessionalId] = useState('')
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get<Professional[]>('/api/public/professionals').then(setProfessionals).catch(() => undefined)
  }, [])

  function load() {
    setLoading(true)
    setError(null)
    api
      .get<Appointment[]>(`/api/admin/appointments?date=${date}`)
      .then(setAppointments)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [date])

  const visible = useMemo(
    () => professionals.filter((professional) => !professionalId || professional.id === Number(professionalId)),
    [professionals, professionalId],
  )

  function move(days: number) {
    const base = new Date(`${date}T00:00:00Z`)
    base.setUTCDate(base.getUTCDate() + days)
    setDate(base.toISOString().slice(0, 10))
  }

  return (
    <div className="stack">
      <div className="row-between wrap">
        <div>
          <h1>Agenda del día</h1>
          <p className="muted">{formatDateLong(date)}</p>
        </div>
        <div className="actions">
          <button className="button ghost" onClick={() => move(-1)} type="button">← Día anterior</button>
          <button className="button ghost" onClick={() => setDate(dateInTz(timezone))} type="button">Hoy</button>
          <button className="button ghost" onClick={() => move(1)} type="button">Día siguiente →</button>
        </div>
      </div>

      <div className="toolbar">
        <label className="field inline">
          <span>Fecha</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="field inline">
          <span>Profesional</span>
          <select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
            <option value="">Todos</option>
            {professionals.map((professional) => (
              <option key={professional.id} value={professional.id}>{professional.name}</option>
            ))}
          </select>
        </label>
      </div>

      <ErrorBox error={error} />
      {loading ? (
        <Loading />
      ) : (
        <div className="agenda-grid">
          {visible.map((professional) => {
            const own = appointments
              .filter((appointment) => appointment.professionalId === professional.id)
              .sort((a, b) => a.start.localeCompare(b.start))
            return (
              <section className="card agenda-column" key={professional.id}>
                <header>
                  <h2>{professional.name}</h2>
                  <p className="muted small">
                    {professional.categoryName} · {professional.locationName}
                  </p>
                </header>
                {own.length === 0 && <p className="muted small">Sin turnos para este día.</p>}
                <ul className="agenda-list">
                  {own.map((appointment) => (
                    <li key={appointment.id}>
                      <button type="button" className="agenda-item" onClick={() => setSelected(appointment)}>
                        <span className="agenda-time">{appointment.start}</span>
                        <span className="agenda-info">
                          <strong>{appointment.patientName}</strong>
                          <small className="muted">{appointment.serviceName} · {appointment.roomName}</small>
                        </span>
                        <StatusBadge status={appointment.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      {selected && (
        <AppointmentDetail
          appointment={selected}
          onClose={() => setSelected(null)}
          onSaved={load}
        />
      )}
    </div>
  )
}
