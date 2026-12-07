import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import type { Appointment, AppointmentStatus, Location } from '../types'
import { STATUSES, STATUS_LABELS } from '../types'
import { ErrorBox, Field, Modal, StatusBadge, formatDateLong, moneyDuration } from '../ui'

export function AppointmentDetail({
  appointment,
  onClose,
  onSaved,
}: {
  appointment: Appointment
  onClose: () => void
  onSaved: (appointment: Appointment) => void
}) {
  const [status, setStatus] = useState<AppointmentStatus>(appointment.status)
  const [date, setDate] = useState(appointment.date)
  const [start, setStart] = useState(appointment.start)
  const [roomId, setRoomId] = useState(String(appointment.roomId))
  const [notes, setNotes] = useState(appointment.notes ?? '')
  const [locations, setLocations] = useState<Location[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<Location[]>('/api/public/locations').then(setLocations).catch(() => undefined)
  }, [])

  const rooms = locations
    .filter((location) => location.id === appointment.locationId)
    .flatMap((location) => location.rooms)

  async function save(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const updated = await api.patch<Appointment>(`/api/admin/appointments/${appointment.id}`, {
        status,
        date,
        start,
        roomId: Number(roomId),
        notes: notes || null,
      })
      onSaved(updated)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el turno')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Turno ${appointment.code}`} onClose={onClose} wide>
      <div className="row-between">
        <div>
          <strong>{appointment.patientName}</strong>
          <p className="muted small">{appointment.patientPhone}</p>
        </div>
        <StatusBadge status={appointment.status} />
      </div>

      <dl className="details two">
        <div><dt>Profesional</dt><dd>{appointment.professionalName}</dd></div>
        <div><dt>Especialidad</dt><dd>{appointment.categoryName}</dd></div>
        <div><dt>Práctica</dt><dd>{appointment.serviceName} ({moneyDuration(appointment.duration)})</dd></div>
        <div><dt>Lugar</dt><dd>{appointment.locationName} · {appointment.roomName}</dd></div>
        <div><dt>Fecha</dt><dd>{formatDateLong(appointment.date)}</dd></div>
        <div><dt>Hora</dt><dd>{appointment.start} hs</dd></div>
      </dl>

      <ErrorBox error={error} />
      <form className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="Estado">
            <select value={status} onChange={(event) => setStatus(event.target.value as AppointmentStatus)}>
              {STATUSES.map((option) => (
                <option key={option} value={option}>{STATUS_LABELS[option]}</option>
              ))}
            </select>
          </Field>
          <Field label="Consultorio">
            <select value={roomId} onChange={(event) => setRoomId(event.target.value)}>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>{room.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Fecha">
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Hora">
            <input type="time" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
        </div>
        <Field label="Nota interna">
          <textarea rows={2} maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <p className="muted small">
          El servidor valida superposiciones, horario de atención y coherencia del estado con la fecha.
          Si el turno se reprograma, avisá al paciente por el canal habitual: la demo no envía mensajes.
        </p>
        <div className="actions">
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
          <button className="button ghost" type="button" onClick={onClose}>Cerrar</button>
        </div>
      </form>
    </Modal>
  )
}
