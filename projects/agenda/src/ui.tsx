import type { ReactNode } from 'react'
import { useEffect } from 'react'
import type { AppointmentStatus } from './types'
import { STATUS_LABELS } from './types'

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <div className="error" role="alert" aria-live="polite">
      {error}
    </div>
  )
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  )
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p className="muted">{label}</p>
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
  full = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  full?: boolean
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    if (!full) return () => document.removeEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose, full])

  return (
    <div className={`modal-backdrop ${full ? 'modal-backdrop-full' : ''}`} onClick={onClose}>
      <div
        className={`modal ${wide ? 'modal-wide' : ''} ${full ? 'modal-full' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function formatDateLong(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`)
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date)
}

export function formatDateShort(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`)
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date)
}

export function dateInTz(timezone: string, offsetDays = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

export function moneyDuration(minutes: number): string {
  return `${minutes} min`
}
