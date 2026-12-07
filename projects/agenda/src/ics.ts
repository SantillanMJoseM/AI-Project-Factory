import type { Appointment } from './types'

const CRLF = '\r\n'

function formatUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

/** Convierte fecha/hora local del consultorio a UTC usando la zona IANA. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  if ([year, month, day, hour, minute].some((value) => Number.isNaN(value))) {
    throw new Error('Fecha u hora inválida')
  }
  const calendar = new Date(Date.UTC(year, month - 1, day))
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day ||
    hour < 0 || hour > 23 || minute < 0 || minute > 59
  ) {
    throw new Error('Fecha u hora inválida')
  }
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(guess))
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const localAsUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'))
  return new Date(guess - (localAsUtc - guess))
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

// RFC 5545: líneas de hasta 75 octetos, continuación con CRLF + espacio.
function fold(line: string): string {
  const encoder = new TextEncoder()
  const chunks: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 74) {
      chunks.push(current)
      current = ' ' + char
      size = 1 + bytes
    } else {
      current += char
      size += bytes
    }
  }
  chunks.push(current)
  return chunks.join(CRLF)
}

export function icsFilename(code: string): string {
  return `turno-${code}.ics`
}

export function appointmentIcs(appointment: Appointment, timeZone: string, now: Date = new Date()): string {
  const start = zonedToUtc(appointment.date, appointment.start, timeZone)
  const end = new Date(start.getTime() + appointment.duration * 60_000)
  const description = [
    `Código: ${appointment.code}`,
    `Profesional: ${appointment.professionalName}`,
    `Práctica: ${appointment.serviceName}`,
    `Lugar: ${appointment.locationName} · ${appointment.roomName}`,
    'Presentate 10 minutos antes con DNI.',
  ].join('\n')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JSCompany//Agenda Consultorios//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointment.code}@agenda.jscompany.com.ar`,
    `DTSTAMP:${formatUtc(now)}`,
    `DTSTART:${formatUtc(start)}`,
    `DTEND:${formatUtc(end)}`,
    `SUMMARY:${escapeText(`${appointment.serviceName} — ${appointment.professionalName}`)}`,
    `LOCATION:${escapeText(`${appointment.locationName} · ${appointment.roomName}`)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `STATUS:${appointment.status === 'cancelada' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(`Recordatorio: turno ${appointment.code}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join(CRLF) + CRLF
}
