import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api } from '../api'
import type { Category, Location, Professional } from '../types'
import { ErrorBox, Field } from '../ui'

interface Option {
  value: string
  label: string
}

interface FieldDef {
  key: string
  label: string
  type?: 'text' | 'number' | 'time' | 'date' | 'color' | 'select'
  options?: Option[]
  optional?: boolean
}

const WEEKDAYS: Option[] = [
  { value: '1', label: 'Lunes' },
  { value: '2', label: 'Martes' },
  { value: '3', label: 'Miércoles' },
  { value: '4', label: 'Jueves' },
  { value: '5', label: 'Viernes' },
  { value: '6', label: 'Sábado' },
  { value: '0', label: 'Domingo' },
]

export function Settings() {
  const [locations, setLocations] = useState<Location[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    Promise.all([
      api.get<Location[]>('/api/public/locations'),
      api.get<Category[]>('/api/public/categories'),
      api.get<Professional[]>('/api/public/professionals'),
    ])
      .then(([locs, cats, pros]) => {
        setLocations(locs)
        setCategories(cats)
        setProfessionals(pros)
      })
      .catch(() => undefined)
  }, [version])

  const locationOptions = locations.map((location) => ({ value: String(location.id), label: location.name }))
  const categoryOptions = categories.map((category) => ({ value: String(category.id), label: category.name }))
  const professionalOptions = professionals.map((professional) => ({
    value: String(professional.id),
    label: `${professional.name} — ${professional.categoryName}`,
  }))
  const reload = () => setVersion((value) => value + 1)

  return (
    <div className="stack">
      <div>
        <h1>Configuración</h1>
        <p className="muted">Sedes, consultorios, profesionales, prácticas y horarios de atención.</p>
      </div>

      <CrudSection
        title="Sedes"
        path="locations"
        onChanged={reload}
        fields={[
          { key: 'name', label: 'Nombre' },
          { key: 'address', label: 'Dirección' },
          { key: 'phone', label: 'Teléfono', optional: true },
        ]}
      />
      <CrudSection
        title="Consultorios"
        path="rooms"
        onChanged={reload}
        fields={[
          { key: 'locationId', label: 'Sede', type: 'select', options: locationOptions },
          { key: 'name', label: 'Nombre' },
        ]}
      />
      <CrudSection
        title="Especialidades"
        path="categories"
        onChanged={reload}
        fields={[
          { key: 'name', label: 'Nombre' },
          { key: 'color', label: 'Color', type: 'color', optional: true },
        ]}
      />
      <CrudSection
        title="Profesionales"
        path="professionals"
        onChanged={reload}
        fields={[
          { key: 'name', label: 'Nombre' },
          { key: 'categoryId', label: 'Especialidad', type: 'select', options: categoryOptions },
          { key: 'locationId', label: 'Sede', type: 'select', options: locationOptions },
        ]}
      />
      <CrudSection
        title="Prácticas"
        path="services"
        onChanged={reload}
        fields={[
          { key: 'professionalId', label: 'Profesional', type: 'select', options: professionalOptions },
          { key: 'name', label: 'Nombre' },
          { key: 'durationMin', label: 'Duración (min)', type: 'number' },
        ]}
      />
      <CrudSection
        title="Horarios de atención"
        path="schedules"
        onChanged={reload}
        fields={[
          { key: 'professionalId', label: 'Profesional', type: 'select', options: professionalOptions },
          { key: 'weekday', label: 'Día', type: 'select', options: WEEKDAYS },
          { key: 'start', label: 'Desde', type: 'time' },
          { key: 'end', label: 'Hasta', type: 'time' },
        ]}
      />
      <CrudSection
        title="Excepciones de agenda"
        path="exceptions"
        onChanged={reload}
        fields={[
          { key: 'professionalId', label: 'Profesional (vacío = toda la sede)', type: 'select', options: professionalOptions, optional: true },
          { key: 'dateFrom', label: 'Desde', type: 'date' },
          { key: 'dateTo', label: 'Hasta', type: 'date' },
          {
            key: 'type',
            label: 'Tipo',
            type: 'select',
            options: [
              { value: 'feriado', label: 'Feriado' },
              { value: 'licencia', label: 'Licencia' },
            ],
          },
          { key: 'reason', label: 'Motivo', optional: true },
        ]}
      />
    </div>
  )
}

function CrudSection({
  title,
  path,
  fields,
  onChanged,
}: {
  title: string
  path: string
  fields: FieldDef[]
  onChanged: () => void
}) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function load() {
    api
      .get<Record<string, unknown>[]>(`/api/admin/${path}`)
      .then(setRows)
      .catch((err: Error) => setError(err.message))
  }

  useEffect(load, [path])

  function startEdit(row: Record<string, unknown>) {
    setEditing(Number(row.id))
    setDraft(Object.fromEntries(fields.map((field) => [field.key, String(row[field.key] ?? '')])))
  }

  function reset() {
    setEditing(null)
    setDraft({})
    setError(null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    const missing = fields.filter((field) => !field.optional && !draft[field.key])
    if (missing.length) {
      setError(`Faltan campos: ${missing.map((field) => field.label).join(', ')}`)
      return
    }
    const payload: Record<string, unknown> = {}
    for (const field of fields) {
      const value = draft[field.key] ?? ''
      if (field.optional && value === '') {
        payload[field.key] = null
        continue
      }
      if (['professionalId', 'categoryId', 'locationId', 'durationMin', 'weekday'].includes(field.key) && value !== '') {
        payload[field.key] = Number(value)
      } else {
        payload[field.key] = value
      }
    }
    setBusy(true)
    try {
      if (editing) await api.patch(`/api/admin/${path}/${editing}`, payload)
      else await api.post(`/api/admin/${path}`, payload)
      reset()
      load()
      onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!window.confirm('¿Eliminar este registro?')) return
    try {
      await api.delete(`/api/admin/${path}/${id}`)
      load()
      onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar')
    }
  }

  return (
    <section className="card">
      <h2>{title}</h2>
      <ErrorBox error={error} />
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {fields.map((field) => <th key={field.key}>{field.label}</th>)}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.id)}>
                {fields.map((field) => (
                  <td key={field.key}>
                    {field.type === 'select'
                      ? field.options?.find((option) => option.value === String(row[field.key]))?.label ?? '—'
                      : String(row[field.key] ?? '—')}
                  </td>
                ))}
                <td className="actions-cell">
                  <button className="button small" type="button" onClick={() => startEdit(row)}>Editar</button>
                  <button className="button small danger" type="button" onClick={() => remove(Number(row.id))}>Eliminar</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={fields.length + 1} className="muted">Sin registros.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <form className="inline-form wrap" onSubmit={submit}>
        {fields.map((field) => (
          <Field key={field.key} label={field.label}>
            {field.type === 'select' ? (
              <select
                value={draft[field.key] ?? ''}
                onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
              >
                <option value="">{field.optional ? 'Todos' : 'Elegí'}</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : (
              <input
                type={field.type ?? 'text'}
                value={draft[field.key] ?? ''}
                onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
              />
            )}
          </Field>
        ))}
        <button className="button primary" type="submit" disabled={busy}>
          {editing ? 'Guardar cambios' : 'Agregar'}
        </button>
        {editing && (
          <button className="button ghost" type="button" onClick={reset}>Cancelar</button>
        )}
      </form>
    </section>
  )
}
