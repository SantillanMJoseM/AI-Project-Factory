import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import type {
  Availability,
  Category,
  Config,
  Professional,
  Service,
  Appointment,
} from '../types'
import { STATUS_LABELS } from '../types'
import { ErrorBox, Field, Loading, Modal, StatusBadge, dateInTz, formatDateLong, moneyDuration } from '../ui'
import { appointmentIcs, icsFilename } from '../ics'

interface Props {
  config: Config
}

function downloadIcs(appointment: Appointment, timezone: string) {
  const blob = new Blob([appointmentIcs(appointment, timezone)], {
    type: 'text/calendar;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = icsFilename(appointment.code)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BookingPage({ config }: Props) {
  const timezone = config.timezone
  const [categories, setCategories] = useState<Category[]>([])
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState<Appointment | null>(null)
  const [ticket, setTicket] = useState<Appointment | null>(null)

  const [categoryId, setCategoryId] = useState('')
  const [professionalId, setProfessionalId] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [date, setDate] = useState(dateInTz(timezone, 1))
  const [start, setStart] = useState('')
  const [patientName, setPatientName] = useState('')
  const [patientPhone, setPatientPhone] = useState('')
  const [notes, setNotes] = useState('')

  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const [waitlistMessage, setWaitlistMessage] = useState<string | null>(null)

  const [lookupCode, setLookupCode] = useState('')
  const [lookup, setLookup] = useState<Appointment | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.get<Category[]>('/api/public/categories'), api.get<Professional[]>('/api/public/professionals')])
      .then(([cats, pros]) => {
        setCategories(cats)
        setProfessionals(pros)
      })
      .catch((err: Error) => setError(err.message))
  }, [])

  useEffect(() => {
    setServices([])
    setServiceId('')
    setStart('')
    if (!professionalId) return
    api
      .get<Service[]>(`/api/public/services?professionalId=${professionalId}`)
      .then((list) => {
        setServices(list)
        if (list.length === 1) setServiceId(String(list[0].id))
      })
      .catch((err: Error) => setError(err.message))
  }, [professionalId])

  useEffect(() => {
    setStart('')
    setAvailability(null)
    if (!professionalId || !serviceId || !date) return
    setLoadingSlots(true)
    api
      .get<Availability>(
        `/api/public/availability?professionalId=${professionalId}&serviceId=${serviceId}&date=${date}`,
      )
      .then(setAvailability)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoadingSlots(false))
  }, [professionalId, serviceId, date])

  const visibleProfessionals = useMemo(
    () => (categoryId ? professionals.filter((p) => p.categoryId === Number(categoryId)) : professionals),
    [professionals, categoryId],
  )

  const selectedProfessional = professionals.find((p) => p.id === Number(professionalId))
  const selectedService = services.find((s) => s.id === Number(serviceId))

  function resetFlow() {
    setConfirmed(null)
    setStart('')
    setPatientName('')
    setPatientPhone('')
    setNotes('')
    setError(null)
  }

  async function submitBooking(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!start) {
      setError('Elegí un horario disponible')
      return
    }
    setBusy(true)
    try {
      const created = await api.post<{ code: string; appointment: Appointment }>('/api/public/appointments', {
        professionalId: Number(professionalId),
        serviceId: Number(serviceId),
        date,
        start,
        patientName,
        patientPhone,
        notes: notes || null,
      })
      setConfirmed(created.appointment)
      setLookupCode(created.code)
      setTicket(created.appointment)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo reservar el turno')
    } finally {
      setBusy(false)
    }
  }

  async function submitWaitlist() {
    setWaitlistMessage(null)
    try {
      await api.post('/api/public/waitlist', {
        patientName,
        patientPhone,
        professionalId: Number(professionalId),
        desiredDate: date,
      })
      setWaitlistMessage('Quedaste en lista de espera. El consultorio te contactará si se libera un turno.')
      setWaitlistOpen(false)
    } catch (err) {
      setWaitlistMessage(err instanceof ApiError ? err.message : 'No se pudo registrar la solicitud')
    }
  }

  async function searchLookup(event: FormEvent) {
    event.preventDefault()
    setLookupError(null)
    setLookup(null)
    try {
      const found = await api.get<Appointment>(`/api/public/appointments/${lookupCode.trim().toUpperCase()}`)
      setLookup(found)
      setTicket(found)
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'No se encontró el turno')
    }
  }

  async function cancelLookup() {
    if (!lookup) return
    if (!window.confirm(`¿Cancelar el turno ${lookup.code} del ${formatDateLong(lookup.date)} a las ${lookup.start}?`)) return
    try {
      await api.post(`/api/public/appointments/${lookup.code}/cancel`)
      setLookup({ ...lookup, status: 'cancelada' })
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'No se pudo cancelar')
    }
  }

  return (
    <div className="site">
      <header className="site-header">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">＋</span>
          <span>
            <strong>{config.vertical.name}</strong>
            <small>{config.vertical.tagline}</small>
          </span>
        </a>
        <nav>
          <a className="button ghost" href="#/admin">Acceso administrador</a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">Proyecto demostrativo · JSCompany</p>
          <h1>Turnos ordenados, sin superposiciones</h1>
          <p className="lead">
            Reservá una consulta en pocos pasos y recibí un código para consultarla o cancelarla.
            {config.demoMode
              ? ' Esta demo usa datos ficticios y se reinicia todos los días.'
              : ' Los datos de esta instalación son propios del consultorio.'}
          </p>
          {config.demoMode && (
            <p className="demo-note">
              Modo demo: los turnos son de ejemplo. El administrador de prueba está disponible en{' '}
              <a href="#/admin">Acceso administrador</a>.
            </p>
          )}
        </section>

        <section className="layout">
          <div className="card booking-card">
            {confirmed ? (
              <Confirmation appointment={confirmed} timezone={timezone} onReset={resetFlow} />
            ) : (
              <>
                <h2>Reservar un turno</h2>
                <ErrorBox error={error} />
                <form className="stack" onSubmit={submitBooking}>
                  <div className="form-grid">
                    <Field label="Especialidad">
                      <select
                        value={categoryId}
                        onChange={(event) => {
                          setCategoryId(event.target.value)
                          setProfessionalId('')
                        }}
                      >
                        <option value="">Todas</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Profesional">
                      <select
                        required
                        value={professionalId}
                        onChange={(event) => setProfessionalId(event.target.value)}
                      >
                        <option value="">Elegí un profesional</option>
                        {visibleProfessionals.map((professional) => (
                          <option key={professional.id} value={professional.id}>
                            {professional.name} — {professional.categoryName}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Práctica">
                      <select
                        required
                        value={serviceId}
                        onChange={(event) => setServiceId(event.target.value)}
                        disabled={!professionalId}
                      >
                        <option value="">Elegí una práctica</option>
                        {services.map((service) => (
                          <option key={service.id} value={service.id}>
                            {service.name} ({moneyDuration(service.durationMin)})
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Fecha">
                      <input
                        type="date"
                        required
                        min={dateInTz(timezone)}
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                      />
                    </Field>
                  </div>

                  {selectedProfessional && (
                    <p className="muted small">
                      {selectedProfessional.locationName} · {selectedProfessional.categoryName}
                    </p>
                  )}

                  <div className="slots" aria-live="polite">
                    {loadingSlots && <Loading label="Buscando horarios…" />}
                    {!loadingSlots && availability && availability.slots.length === 0 && (
                      <div className="empty">
                        <p>No hay horarios libres para esa fecha.</p>
                        <button type="button" className="button ghost" onClick={() => setWaitlistOpen((open) => !open)}>
                          Anotarme en lista de espera
                        </button>
                      </div>
                    )}
                    {!loadingSlots &&
                      availability?.slots.map((slot) => (
                        <button
                          type="button"
                          key={slot}
                          className={`slot ${start === slot ? 'slot-selected' : ''}`}
                          aria-pressed={start === slot}
                          onClick={() => setStart(slot)}
                        >
                          {slot}
                        </button>
                      ))}
                  </div>

                  {waitlistOpen && (
                    <div className="inline-form">
                      <Field label="Nombre y apellido">
                        <input required value={patientName} onChange={(e) => setPatientName(e.target.value)} />
                      </Field>
                      <Field label="Teléfono">
                        <input required value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} />
                      </Field>
                      <button className="button" type="button" onClick={submitWaitlist}>Solicitar</button>
                    </div>
                  )}
                  {waitlistMessage && <p className="notice">{waitlistMessage}</p>}

                  <h3>Datos del paciente</h3>
                  <div className="form-grid">
                    <Field label="Nombre y apellido">
                      <input
                        required
                        autoComplete="name"
                        value={patientName}
                        onChange={(event) => setPatientName(event.target.value)}
                      />
                    </Field>
                    <Field label="Teléfono">
                      <input
                        required
                        autoComplete="tel"
                        value={patientPhone}
                        onChange={(event) => setPatientPhone(event.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="Nota para el consultorio (opcional)">
                    <textarea rows={2} maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} />
                  </Field>

                  <button className="button primary" type="submit" disabled={busy || !start}>
                    {busy ? 'Reservando…' : start ? `Confirmar turno ${start}` : 'Elegí un horario'}
                  </button>
                  <p className="muted small">
                    Al reservar aceptás que este es un proyecto demostrativo. No se envían mensajes ni
                    recordatorios.
                  </p>
                </form>
              </>
            )}
          </div>

          <aside className="stack">
            <div className="card">
              <h2>Consultar mi turno</h2>
              <form className="inline-form" onSubmit={searchLookup}>
                <Field label="Código de turno">
                  <input
                    placeholder="TUR-XXXX"
                    value={lookupCode}
                    onChange={(event) => setLookupCode(event.target.value.toUpperCase())}
                  />
                </Field>
                <button className="button" type="submit">Buscar</button>
              </form>
              <ErrorBox error={lookupError} />
              {lookup && (
                <div className="lookup-result">
                  <div className="row-between">
                    <strong>{lookup.code}</strong>
                    <StatusBadge status={lookup.status} />
                  </div>
                  <p>
                    {formatDateLong(lookup.date)} · {lookup.start} hs
                  </p>
                  <p className="muted">
                    {lookup.professionalName} · {lookup.serviceName}
                  </p>
                  <p className="muted small">
                    {lookup.patientName} · {lookup.patientPhone}
                  </p>
                  <div className="actions">
                    <button className="button" type="button" onClick={() => setTicket(lookup)}>
                      Ver turno completo
                    </button>
                    {(lookup.status === 'pendiente' || lookup.status === 'confirmada') && (
                      <button className="button danger" type="button" onClick={cancelLookup}>
                        Cancelar turno
                      </button>
                    )}
                  </div>
                  {lookup.status === 'cancelada' && <p className="notice">Este turno fue cancelado.</p>}
                  {lookup.status === 'en_sala' && <p className="notice">El paciente está en sala.</p>}
                  {lookup.status === 'atendida' && <p className="notice">Turno atendido.</p>}
                  {lookup.status === 'ausente' && <p className="notice">El paciente no se presentó.</p>}
                </div>
              )}
            </div>

            <div className="card">
              <h2>Cómo funciona</h2>
              <ol className="steps">
                <li>Elegís especialidad, profesional y fecha.</li>
                <li>Seleccionás un horario libre de la agenda real del consultorio.</li>
                <li>Recibís un código para consultar o cancelar el turno.</li>
              </ol>
              <p className="muted small">
                Sin cuenta, sin llamados y sin recordatorios automáticos. Los turnos cancelados liberan
                el horario.
              </p>
            </div>
          </aside>
        </section>
      </main>

      <footer className="site-footer">
        <p>
          {config.vertical.name} — proyecto demostrativo de <strong>JSCompany</strong>. Datos
          ficticios, sin información clínica.
        </p>
        <p className="muted small">Zona horaria: {config.timezone} · Estados: {Object.values(STATUS_LABELS).join(' · ')}</p>
      </footer>

      {ticket && (
        <TicketScreen appointment={ticket} timezone={timezone} onClose={() => setTicket(null)} />
      )}
    </div>
  )
}

function TicketScreen({
  appointment,
  timezone,
  onClose,
}: {
  appointment: Appointment
  timezone: string
  onClose: () => void
}) {
  return (
    <Modal title="Detalle del turno" onClose={onClose} full>
      <div className="ticket">
        <div className="ticket-hero">
          <span className="confirmation-icon" aria-hidden="true">✓</span>
          <p className="eyebrow">Código de turno</p>
          <p className="ticket-code">{appointment.code}</p>
          <StatusBadge status={appointment.status} />
        </div>

        <div className="ticket-when">
          <span className="ticket-date">{formatDateLong(appointment.date)}</span>
          <span className="ticket-time">{appointment.start} hs</span>
          <span className="muted small">{moneyDuration(appointment.duration)}</span>
        </div>

        <dl className="ticket-details">
          <div><dt>Paciente</dt><dd>{appointment.patientName}</dd></div>
          <div><dt>Profesional</dt><dd>{appointment.professionalName}</dd></div>
          <div><dt>Práctica</dt><dd>{appointment.serviceName}</dd></div>
          <div><dt>Lugar</dt><dd>{appointment.locationName} · {appointment.roomName}</dd></div>
          <div><dt>Teléfono</dt><dd>{appointment.patientPhone}</dd></div>
        </dl>

        <p className="ticket-note">
          Presentate 10 minutos antes con DNI. Guardá el código para consultar o cancelar el turno.
          El archivo descargado se abre en el calendario del teléfono o la computadora.
        </p>

        <div className="ticket-actions">
          <button
            className="button primary"
            type="button"
            onClick={() => downloadIcs(appointment, timezone)}
          >
            Descargar turno (.ics)
          </button>
          <button className="button ghost" type="button" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Confirmation({
  appointment,
  timezone,
  onReset,
}: {
  appointment: Appointment
  timezone: string
  onReset: () => void
}) {
  return (
    <div className="confirmation" aria-live="polite">
      <span className="confirmation-icon" aria-hidden="true">✓</span>
      <h2>Turno reservado</h2>
      <p className="muted">Guardá este código para consultar o cancelar el turno.</p>
      <p className="code">{appointment.code}</p>
      <dl className="details">
        <div><dt>Paciente</dt><dd>{appointment.patientName}</dd></div>
        <div><dt>Fecha</dt><dd>{formatDateLong(appointment.date)}</dd></div>
        <div><dt>Hora</dt><dd>{appointment.start} hs ({moneyDuration(appointment.duration)})</dd></div>
        <div><dt>Profesional</dt><dd>{appointment.professionalName}</dd></div>
        <div><dt>Práctica</dt><dd>{appointment.serviceName}</dd></div>
        <div><dt>Lugar</dt><dd>{appointment.locationName} · {appointment.roomName}</dd></div>
        <div><dt>Estado</dt><dd><StatusBadge status={appointment.status} /></dd></div>
      </dl>
      <div className="actions confirmation-actions">
        <button className="button primary" type="button" onClick={onReset}>
          Reservar otro turno
        </button>
        <button
          className="button"
          type="button"
          onClick={() => downloadIcs(appointment, timezone)}
        >
          Descargar (.ics)
        </button>
      </div>
    </div>
  )
}
