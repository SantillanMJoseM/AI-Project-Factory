import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import type { Appointment, Professional, Service } from '../types'
import { STATUSES, STATUS_LABELS } from '../types'
import { ErrorBox, Field, Loading, Modal, StatusBadge, dateInTz, formatDateShort } from '../ui'
import { AppointmentDetail } from './AppointmentDetail'

export function Appointments({ timezone }: { timezone: string }) {
  const [date, setDate] = useState('')
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Appointment[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [creating, setCreating] = useState(false)

  function load() {
    const params = new URLSearchParams()
    if (date) params.set('date', date)
    if (status) params.set('status', status)
    if (query) params.set('q', query)
    setError(null)
    api
      .get<Appointment[]>(`/api/admin/appointments?${params.toString()}`)
      .then(setRows)
      .catch((err: Error) => setError(err.message))
  }

  useEffect(load, [date, status, query])

  return (
    <div className="stack">
      <div className="row-between wrap">
        <div>
          <h1>Turnos</h1>
          <p className="muted">Buscá, filtrá y actualizá el estado de cada turno.</p>
        </div>
        <button className="button primary" type="button" onClick={() => setCreating(true)}>
          Nuevo turno
        </button>
      </div>

      <div className="toolbar">
        <label className="field inline">
          <span>Fecha</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="field inline">
          <span>Estado</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todos</option>
            {STATUSES.map((option) => (
              <option key={option} value={option}>{STATUS_LABELS[option]}</option>
            ))}
          </select>
        </label>
        <label className="field inline grow">
          <span>Buscar</span>
          <input
            placeholder="Paciente, teléfono o código"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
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
                <th>Hora</th>
                <th>Paciente</th>
                <th>Profesional</th>
                <th>Práctica</th>
                <th>Código</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((appointment) => (
                <tr key={appointment.id}>
                  <td>{formatDateShort(appointment.date)}</td>
                  <td>{appointment.start}</td>
                  <td>
                    <button className="link" type="button" onClick={() => setSelected(appointment)}>
                      {appointment.patientName}
                    </button>
                    <div className="muted small">{appointment.patientPhone}</div>
                  </td>
                  <td>{appointment.professionalName}</td>
                  <td>{appointment.serviceName}</td>
                  <td><code>{appointment.code}</code></td>
                  <td><StatusBadge status={appointment.status} /></td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">No hay turnos con esos filtros.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <AppointmentDetail appointment={selected} onClose={() => setSelected(null)} onSaved={load} />
      )}
      {creating && (
        <NewAppointment
          timezone={timezone}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false)
            load()
          }}
        />
      )}
    </div>
  )
}

function NewAppointment({
  timezone,
  onClose,
  onCreated,
}: {
  timezone: string
  onClose: () => void
  onCreated: () => void
}) {
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [professionalId, setProfessionalId] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [date, setDate] = useState(dateInTz(timezone))
  const [start, setStart] = useState('09:00')
  const [patientName, setPatientName] = useState('')
  const [patientPhone, setPatientPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<Professional[]>('/api/public/professionals').then(setProfessionals).catch(() => undefined)
  }, [])

  useEffect(() => {
    setServices([])
    setServiceId('')
    if (!professionalId) return
    api
      .get<Service[]>(`/api/public/services?professionalId=${professionalId}`)
      .then((list) => {
        setServices(list)
        if (list.length === 1) setServiceId(String(list[0].id))
      })
      .catch(() => undefined)
  }, [professionalId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await api.post('/api/admin/appointments', {
        professionalId: Number(professionalId),
        serviceId: Number(serviceId),
        date,
        start,
        patientName,
        patientPhone,
        notes: notes || null,
      })
      onCreated()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear el turno')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Nuevo turno" onClose={onClose} wide>
      <ErrorBox error={error} />
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Profesional">
            <select required value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
              <option value="">Elegí un profesional</option>
              {professionals.map((professional) => (
                <option key={professional.id} value={professional.id}>
                  {professional.name} — {professional.categoryName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Práctica">
            <select required value={serviceId} onChange={(event) => setServiceId(event.target.value)} disabled={!professionalId}>
              <option value="">Elegí una práctica</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} ({service.durationMin} min)
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fecha">
            <input type="date" required min={dateInTz(timezone)} value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Hora">
            <input type="time" required value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label="Paciente">
            <input required value={patientName} onChange={(event) => setPatientName(event.target.value)} />
          </Field>
          <Field label="Teléfono">
            <input required value={patientPhone} onChange={(event) => setPatientPhone(event.target.value)} />
          </Field>
        </div>
        <Field label="Nota">
          <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div className="actions">
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? 'Creando…' : 'Crear turno'}
          </button>
          <button className="button ghost" type="button" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </Modal>
  )
}
