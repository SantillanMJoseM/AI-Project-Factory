import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { CalendarDays } from 'lucide-react'
import type { AppointmentStatus, Brand } from './types'
import { STATUS_LABELS } from './types'
import { commitLabel, logoUrl, versionLabel } from './branding'

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>
}

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <CalendarDays size={20} strokeWidth={2} />
    </span>
  )
}

export function BrandLogo({ brand, className = '' }: { brand: Brand; className?: string }) {
  const src = logoUrl(brand)
  if (src) return <img className={`brand-logo ${className}`.trim()} src={src} alt="" />
  return <BrandMark />
}

export function DevSignature({
  version,
  commit,
  className = '',
}: {
  version: string
  commit: string
  className?: string
}) {
  return (
    <p className={`dev-signature ${className}`.trim()}>
      Desarrollado por <strong>JSCompany</strong>
      <span aria-hidden="true"> | </span>
      {versionLabel(version)}
      <span aria-hidden="true"> | </span>
      Commit {commitLabel(commit)}
    </p>
  )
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
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previous = document.activeElement as HTMLElement | null
    const focusables = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hasAttribute('disabled'))

    dialog.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    if (full) document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      if (full) document.body.style.overflow = previousOverflow
      previous?.focus()
    }
  }, [full])

  return (
    <div className={`modal-backdrop ${full ? 'modal-backdrop-full' : ''}`} onClick={onClose}>
      <div
        ref={dialogRef}
        tabIndex={-1}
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
