import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarPlus, LogIn, Search } from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  Availability,
  Brand,
  Category,
  Config,
  Professional,
  Service,
  Appointment,
} from '../types'
import { STATUS_HEADLINES, STATUS_LABELS } from '../types'
import {
  BrandLogo,
  DevSignature,
  ErrorBox,
  Field,
  Loading,
  Modal,
  StatusBadge,
  dateInTz,
  formatDateLong,
  moneyDuration,
} from '../ui'
import { downloadTicketImage } from '../ticket-image'
import { watermarkUrl } from '../branding'

interface Props {
  config: Config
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

  const [lookupMode, setLookupMode] = useState<'code' | 'phone'>('code')
  const [lookupCode, setLookupCode] = useState('')
  const [lookupSuffix, setLookupSuffix] = useState('')
  const [lookupPhone, setLookupPhone] = useState('')
  const [lookup, setLookup] = useState<Appointment | null>(null)
  const [phoneResults, setPhoneResults] = useState<Appointment[]>([])
  const [phoneSearched, setPhoneSearched] = useState(false)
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
    let active = true
    setServices([])
    setServiceId('')
    setStart('')
    if (!professionalId) return
    api
      .get<Service[]>(`/api/public/services?professionalId=${professionalId}`)
      .then((list) => {
        if (!active) return
        setServices(list)
        if (list.length === 1) setServiceId(String(list[0].id))
      })
      .catch((err: Error) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [professionalId])

  useEffect(() => {
    let active = true
    setStart('')
    setAvailability(null)
    if (!professionalId || !serviceId || !date) return
    setLoadingSlots(true)
    api
      .get<Availability>(
        `/api/public/availability?professionalId=${professionalId}&serviceId=${serviceId}&date=${date}`,
      )
      .then((result) => {
        if (active) setAvailability(result)
      })
      .catch((err: Error) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoadingSlots(false)
      })
    return () => {
      active = false
    }
  }, [professionalId, serviceId, date])

  const visibleProfessionals = useMemo(
    () => (categoryId ? professionals.filter((p) => p.categoryId === Number(categoryId)) : professionals),
    [professionals, categoryId],
  )

  const selectedProfessional = professionals.find((p) => p.id === Number(professionalId))
  const selectedService = services.find((s) => s.id === Number(serviceId))
  const watermark = watermarkUrl(config.brand)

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
    setPhoneResults([])
    setPhoneSearched(false)
    try {
      if (lookupMode === 'phone') {
        const found = await api.post<Appointment[]>('/api/public/appointments/by-phone', {
          phone: lookupPhone,
        })
        setPhoneResults(found)
        setPhoneSearched(true)
        return
      }
      const found = await api.post<Appointment>('/api/public/appointments/lookup', {
        code: lookupCode.trim().toUpperCase(),
        phone: lookupSuffix,
      })
      setLookup(found)
      setTicket(found)
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'No se encontró el turno')
    }
  }

  function changeLookupMode(mode: 'code' | 'phone') {
    setLookupMode(mode)
    setLookup(null)
    setPhoneResults([])
    setPhoneSearched(false)
    setLookupError(null)
    setTicket(null)
  }

  async function openPhoneResult(item: Appointment) {
    const digits = lookupPhone.replace(/\D/g, '')
    setLookupCode(item.code)
    setLookupSuffix(digits.slice(-4))
    setLookupMode('code')
    setLookupError(null)
    try {
      const found = await api.post<Appointment>('/api/public/appointments/lookup', {
        code: item.code,
        phone: digits,
      })
      setLookup(found)
      setTicket(found)
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'No se pudo abrir el turno')
    }
  }

  async function cancelLookup() {
    if (!lookup) return
    if (!window.confirm(`¿Cancelar el turno ${lookup.code} del ${formatDateLong(lookup.date)} a las ${lookup.start}?`)) return
    try {
      await api.post(`/api/public/appointments/${lookup.code}/cancel`, { phone: lookupSuffix })
      setLookup({ ...lookup, status: 'cancelada' })
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'No se pudo cancelar')
    }
  }

  return (
    <div className="site">
      {watermark && (
        <img className="site-watermark" src={watermark} alt="" aria-hidden="true" />
      )}
      <header className="site-header">
        <a className="brand" href="#/">
          <BrandLogo brand={config.brand} />
          <span>
            <strong>{config.brand.name}</strong>
            <small>{config.brand.info || config.vertical.tagline}</small>
          </span>
        </a>
        <nav className="site-nav" aria-label="Secciones del sitio">
          <a href="#reservar">
            <CalendarPlus size={16} aria-hidden="true" />
            Reservar
          </a>
          <a href="#consultar">
            <Search size={16} aria-hidden="true" />
            Consultar
          </a>
          <a className="button ghost small" href="#/admin">
            <LogIn size={16} aria-hidden="true" />
            Administración
          </a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">{config.brand.name}</p>
            <h1>Reservá tu turno en pocos pasos</h1>
            <p className="lead">
              Elegí profesional, práctica, fecha y horario. Al final recibís un código y una imagen
              del turno para guardar.
            </p>
            <div className="hero-actions">
              <a className="button primary" href="#reservar">
                <CalendarPlus size={18} aria-hidden="true" />
                Buscar horario
              </a>
              <a className="button ghost" href="#consultar">
                <Search size={18} aria-hidden="true" />
                Consultar turno
              </a>
            </div>
            {config.demoMode && (
              <p className="demo-note">
                Modo demo: datos ficticios, sin información clínica. El administrador de prueba
                está en <a href="#/admin">Acceso administrador</a>.
              </p>
            )}
          </div>

          <aside className="hero-card">
            <p className="eyebrow">Cómo funciona</p>
            <ol className="hero-steps">
              <li>
                <span>1</span>
                <div><strong>Elegí</strong><small>Profesional, práctica y fecha.</small></div>
              </li>
              <li>
                <span>2</span>
                <div><strong>Reservá</strong><small>Un horario libre y tus datos.</small></div>
              </li>
              <li>
                <span>3</span>
                <div><strong>Guardá</strong><small>La imagen con tu código de turno.</small></div>
              </li>
            </ol>
          </aside>
        </section>

        <section className="layout" id="reservar">
          <div className="card booking-card">
            {confirmed ? (
              <Confirmation
                appointment={confirmed}
                brand={config.brand}
                demoMode={config.demoMode}
                onReset={resetFlow}
              />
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
            <div className="card" id="consultar">
              <h2>Consultar mi turno</h2>
              <div className="lookup-tabs" role="tablist" aria-label="Buscar turno por">
                <button
                  type="button"
                  role="tab"
                  aria-selected={lookupMode === 'code'}
                  className={lookupMode === 'code' ? 'active' : ''}
                  onClick={() => changeLookupMode('code')}
                >
                  Por código
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={lookupMode === 'phone'}
                  className={lookupMode === 'phone' ? 'active' : ''}
                  onClick={() => changeLookupMode('phone')}
                >
                  Por teléfono
                </button>
              </div>
              <form className="inline-form lookup-form" onSubmit={searchLookup}>
                {lookupMode === 'code' ? (
                  <>
                    <Field label="Código de turno">
                      <input
                        placeholder="TUR-XXXXXXXXXX"
                        value={lookupCode}
                        onChange={(event) => setLookupCode(event.target.value.toUpperCase())}
                      />
                    </Field>
                    <Field label="Últimos 4 dígitos del teléfono">
                      <input
                        inputMode="numeric"
                        autoComplete="tel"
                        placeholder="0101"
                        maxLength={4}
                        value={lookupSuffix}
                        onChange={(event) => setLookupSuffix(event.target.value.replace(/\D/g, ''))}
                      />
                    </Field>
                  </>
                ) : (
                  <Field label="Teléfono usado al reservar">
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="351 555 0101"
                      value={lookupPhone}
                      onChange={(event) => setLookupPhone(event.target.value)}
                    />
                  </Field>
                )}
                <button className="button" type="submit">Buscar</button>
              </form>
              <ErrorBox error={lookupError} />
              {lookupMode === 'phone' && phoneSearched && phoneResults.length === 0 && !lookupError && (
                <p className="notice">No encontramos turnos próximos con ese teléfono.</p>
              )}
              {lookupMode === 'phone' && phoneResults.length > 0 && (
                <div className="lookup-result">
                  <p className="muted small">Turnos próximos encontrados:</p>
                  <ul className="phone-results">
                    {phoneResults.map((item) => (
                      <li key={item.code}>
                        <div className="row-between">
                          <strong>{item.code}</strong>
                          <StatusBadge status={item.status} />
                        </div>
                        <p>{formatDateLong(item.date)} · {item.start} hs</p>
                        <p className="muted">{item.professionalName} · {item.serviceName}</p>
                        <p className="muted small">{item.patientName}</p>
                        <button className="button small" type="button" onClick={() => openPhoneResult(item)}>
                          Ver turno completo
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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
                  <p className="muted small">{lookup.patientName}</p>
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
              <h2>Información</h2>
              <p className="muted">{config.brand.info || config.vertical.tagline}</p>
              <p className="muted small">
                La recepción confirma el turno. No se envían mensajes ni recordatorios automáticos.
                Los turnos cancelados liberan el horario.
              </p>
            </div>
          </aside>
        </section>
      </main>

      <footer className="site-footer">
        <p>
          <strong>{config.brand.name}</strong>
          {config.brand.info ? ` — ${config.brand.info}` : ''}
        </p>
        <p className="muted small">Zona horaria: {config.timezone} · Estados: {Object.values(STATUS_LABELS).join(' · ')}</p>
        <DevSignature version={config.version} commit={config.commit} />
      </footer>

      {ticket && (
        <TicketScreen
          appointment={ticket}
          brand={config.brand}
          demoMode={config.demoMode}
          onClose={() => setTicket(null)}
        />
      )}
    </div>
  )
}

function TicketScreen({
  appointment,
  brand,
  demoMode,
  onClose,
}: {
  appointment: Appointment
  brand: Brand
  demoMode: boolean
  onClose: () => void
}) {
  const [downloadError, setDownloadError] = useState<string | null>(null)

  async function handleDownload() {
    setDownloadError(null)
    try {
      await downloadTicketImage(appointment, brand, demoMode)
    } catch {
      setDownloadError('No se pudo descargar la imagen. Probá de nuevo.')
    }
  }

  return (
    <Modal title="Turno" onClose={onClose} full>
      <div className="ticket">
        <div className="ticket-hero">
          <div className="ticket-brand-row">
            <BrandLogo brand={brand} className="ticket-logo" />
            <p className="ticket-brand">{brand.name}</p>
          </div>
          <h2 className="ticket-title">{STATUS_HEADLINES[appointment.status]}</h2>
        </div>

        <div className="ticket-when">
          <span className="ticket-date">{formatDateLong(appointment.date)}</span>
          <span className="ticket-time">
            {appointment.start}
            <small> hs</small>
          </span>
          <span className="ticket-duration">{moneyDuration(appointment.duration)}</span>
        </div>

        <dl className="ticket-details">
          <div><dt>Paciente</dt><dd>{appointment.patientName}</dd></div>
          <div><dt>Profesional</dt><dd>{appointment.professionalName}</dd></div>
          <div><dt>Práctica</dt><dd>{appointment.serviceName}</dd></div>
          <div><dt>Lugar</dt><dd>{appointment.locationName} · {appointment.roomName}</dd></div>
        </dl>

        <div className="ticket-code-box">
          <span className="ticket-code-label">Código de turno</span>
          <strong className="ticket-code">{appointment.code}</strong>
        </div>

        <p className="ticket-note">
          Presentate 10 minutos antes con tu DNI. Guardá o mostrá esta imagen en la recepción.
        </p>

        <ErrorBox error={downloadError} />

        <div className="ticket-actions">
          <button className="button primary" type="button" onClick={handleDownload}>
            Descargar imagen del turno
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
  brand,
  demoMode,
  onReset,
}: {
  appointment: Appointment
  brand: Brand
  demoMode: boolean
  onReset: () => void
}) {
  const [downloadError, setDownloadError] = useState<string | null>(null)

  async function handleDownload() {
    setDownloadError(null)
    try {
      await downloadTicketImage(appointment, brand, demoMode)
    } catch {
      setDownloadError('No se pudo descargar la imagen. Probá de nuevo.')
    }
  }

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
      <ErrorBox error={downloadError} />
      <div className="actions confirmation-actions">
        <button className="button primary" type="button" onClick={handleDownload}>
          Descargar imagen
        </button>
        <button className="button" type="button" onClick={onReset}>
          Reservar otro turno
        </button>
      </div>
    </div>
  )
}
