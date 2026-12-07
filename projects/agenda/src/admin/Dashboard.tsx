import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Dashboard as DashboardData } from '../types'
import { STATUSES, STATUS_LABELS } from '../types'
import { ErrorBox, Loading, StatusBadge, dateInTz, formatDateLong, formatDateShort } from '../ui'

export function Dashboard({ timezone }: { timezone: string }) {
  const [date, setDate] = useState(dateInTz(timezone))
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setData(null)
    api
      .get<DashboardData>(`/api/admin/dashboard?date=${date}`)
      .then(setData)
      .catch((err: Error) => setError(err.message))
  }, [date])

  if (error) return <ErrorBox error={error} />
  if (!data) return <Loading />

  const weekMax = Math.max(1, ...data.week.map((day) => day.pendiente + day.confirmada + day.en_sala + day.atendida + day.ausente + day.cancelada))

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1>Panel del consultorio</h1>
          <p className="muted">{formatDateLong(date)}</p>
        </div>
        <label className="field inline">
          <span>Fecha</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
      </div>

      <div className="metrics">
        <div className="metric">
          <span>Turnos</span>
          <strong>{data.total}</strong>
        </div>
        {STATUSES.map((status) => (
          <div key={status} className={`metric metric-${status}`}>
            <span>{STATUS_LABELS[status]}</span>
            <strong>{data.statusCounts[status] ?? 0}</strong>
          </div>
        ))}
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Ocupación por profesional</h2>
          {data.occupancy.length === 0 && <p className="muted">Sin profesionales cargados.</p>}
          <div className="stack">
            {data.occupancy.map((professional) => (
              <div key={professional.id} className="occupancy">
                <div className="row-between">
                  <span>
                    <strong>{professional.name}</strong>{' '}
                    <small className="muted">· {professional.categoryName} · {professional.locationName}</small>
                  </span>
                  <span>{professional.occupancy}%</span>
                </div>
                <div className="bar" role="img" aria-label={`Ocupación ${professional.occupancy}%`}>
                  <span style={{ width: `${professional.occupancy}%` }} />
                </div>
                <small className="muted">
                  {professional.bookedMin} de {professional.capacityMin} minutos reservados
                </small>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Turnos por especialidad</h2>
          {data.byCategory.length === 0 && <p className="muted">Sin turnos para la fecha.</p>}
          <div className="chips">
            {data.byCategory.map((category) => (
              <span key={category.id} className="chip" style={{ borderColor: category.color }}>
                <i style={{ background: category.color }} aria-hidden="true" />
                {category.name} <strong>{category.total}</strong>
              </span>
            ))}
          </div>
          <h2 className="spaced">Próximos turnos</h2>
          <ul className="list">
            {data.upcoming.map((appointment) => (
              <li key={appointment.id}>
                <div>
                  <strong>{formatDateShort(appointment.date)} · {appointment.start}</strong>
                  <span className="muted"> {appointment.patientName}</span>
                  <div className="muted small">
                    {appointment.professionalName} · {appointment.serviceName}
                  </div>
                </div>
                <StatusBadge status={appointment.status} />
              </li>
            ))}
            {data.upcoming.length === 0 && <li className="muted">No hay turnos próximos.</li>}
          </ul>
        </section>
      </div>

      <section className="card">
        <h2>Próximos 7 días</h2>
        <div className="week-chart">
          {data.week.map((day) => {
            const total = day.pendiente + day.confirmada + day.en_sala + day.atendida + day.ausente + day.cancelada
            return (
              <div key={day.date} className="week-col" title={`${day.date}: ${total} turnos`}>
                <span className="week-value">{total}</span>
                <div className="week-bar">
                  <span style={{ height: `${Math.round((total / weekMax) * 100)}%` }} />
                </div>
                <small>{formatDateShort(day.date)}</small>
              </div>
            )
          })}
        </div>
        <p className="muted small">Altura según cantidad de turnos. Pasá el mouse para ver el detalle por fecha.</p>
      </section>
    </div>
  )
}
