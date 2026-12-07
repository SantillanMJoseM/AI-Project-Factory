import type { Appointment, Brand } from './types'
import { STATUS_HEADLINES } from './types'
import { brandPalette } from './shared/color'

export const TICKET_IMAGE_WIDTH = 1080
export const TICKET_IMAGE_HEIGHT = 1350

export function ticketImageFilename(code: string): string {
  return `turno-${code}.png`
}

export function ticketDateLabel(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`)
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(date)
    .replace(',', '')
    .toUpperCase()
}

// Colores neutros; los institucionales se derivan de la marca.
const COLORS = {
  paper: '#f4f2ec',
  card: '#fffdf8',
  ink: '#1c2430',
  muted: '#4f5a68',
  line: '#ddd9cf',
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

type Context = CanvasRenderingContext2D

export interface TicketImageOptions {
  brand: Brand
  demoMode: boolean
  logo?: HTMLImageElement | null
}

function roundedRect(ctx: Context, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function setFont(ctx: Context, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${FONT}`
}

function fittedSize(
  ctx: Context,
  text: string,
  weight: number,
  maxWidth: number,
  start: number,
  min: number,
): number {
  let size = start
  while (size > min) {
    setFont(ctx, weight, size)
    if (ctx.measureText(text).width <= maxWidth) return size
    size -= 2
  }
  return min
}

function drawText(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  weight: number,
  size: number,
  color: string,
) {
  setFont(ctx, weight, size)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function drawFitted(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  weight: number,
  maxWidth: number,
  start: number,
  min: number,
  color: string,
) {
  drawText(ctx, text, x, y, weight, fittedSize(ctx, text, weight, maxWidth, start, min), color)
}

function drawLabel(ctx: Context, text: string, x: number, y: number) {
  drawText(ctx, text, x, y, 700, 30, COLORS.muted)
}

/** Dibuja el comprobante en un canvas 1080×1350. Exportado para verificación. */
export function drawTicket(
  ctx: Context,
  appointment: Appointment,
  options: TicketImageOptions,
): void {
  const { brand, demoMode, logo } = options
  const palette = brandPalette(brand.primary, brand.secondary)
  ctx.clearRect(0, 0, TICKET_IMAGE_WIDTH, TICKET_IMAGE_HEIGHT)
  ctx.fillStyle = COLORS.paper
  ctx.fillRect(0, 0, TICKET_IMAGE_WIDTH, TICKET_IMAGE_HEIGHT)

  const cardX = 56
  const cardY = 120
  const cardW = TICKET_IMAGE_WIDTH - cardX * 2
  const cardH = 1120
  roundedRect(ctx, cardX, cardY, cardW, cardH, 28)
  ctx.fillStyle = COLORS.card
  ctx.fill()

  const x = cardX + 56
  const maxWidth = cardW - 112

  // Marca institucional: logo si existe, nombre siempre.
  let brandX = x
  if (logo) {
    const maxLogoWidth = 150
    const maxLogoHeight = 44
    const scale = Math.min(maxLogoWidth / logo.width, maxLogoHeight / logo.height, 1)
    const logoWidth = logo.width * scale
    const logoHeight = logo.height * scale
    ctx.drawImage(logo, x, cardY + 26, logoWidth, logoHeight)
    brandX = x + logoWidth + 14
  }
  drawFitted(
    ctx,
    (brand.name || 'Turnos').toUpperCase(),
    brandX,
    cardY + 58,
    700,
    x + maxWidth - brandX,
    30,
    18,
    palette.brand,
  )
  ctx.strokeStyle = COLORS.line
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, cardY + 76)
  ctx.lineTo(x + maxWidth, cardY + 76)
  ctx.stroke()

  // Estado
  drawFitted(
    ctx,
    STATUS_HEADLINES[appointment.status],
    x,
    cardY + 130,
    700,
    maxWidth,
    46,
    34,
    COLORS.ink,
  )

  // Fecha
  drawLabel(ctx, 'FECHA', x, cardY + 190)
  drawFitted(ctx, ticketDateLabel(appointment.date), x, cardY + 240, 700, maxWidth, 50, 34, COLORS.ink)

  // Hora y duración
  setFont(ctx, 800, 150)
  ctx.fillStyle = palette.brandDark
  ctx.fillText(appointment.start, x, cardY + 410)
  const timeWidth = ctx.measureText(appointment.start).width
  drawText(ctx, 'hs', x + timeWidth + 18, cardY + 402, 600, 42, COLORS.muted)
  drawText(ctx, `${appointment.duration} minutos`, x, cardY + 460, 500, 30, COLORS.muted)

  ctx.strokeStyle = COLORS.line
  ctx.beginPath()
  ctx.moveTo(x, cardY + 500)
  ctx.lineTo(x + maxWidth, cardY + 500)
  ctx.stroke()

  // Datos del turno
  drawLabel(ctx, 'PACIENTE', x, cardY + 540)
  drawFitted(ctx, appointment.patientName, x, cardY + 580, 600, maxWidth, 42, 30, COLORS.ink)

  drawLabel(ctx, 'PROFESIONAL', x, cardY + 640)
  drawFitted(ctx, appointment.professionalName, x, cardY + 680, 600, maxWidth, 42, 30, COLORS.ink)

  drawLabel(ctx, 'PRÁCTICA', x, cardY + 740)
  drawFitted(ctx, appointment.serviceName, x, cardY + 780, 600, maxWidth, 42, 30, COLORS.ink)

  drawLabel(ctx, 'LUGAR', x, cardY + 840)
  drawFitted(
    ctx,
    `${appointment.locationName} · ${appointment.roomName}`,
    x,
    cardY + 880,
    600,
    maxWidth,
    40,
    28,
    COLORS.ink,
  )

  // Código
  const boxY = cardY + cardH - 205
  roundedRect(ctx, x, boxY, maxWidth, 140, 22)
  ctx.fillStyle = palette.brandSoft
  ctx.fill()
  drawText(ctx, 'CÓDIGO DE TURNO', x + 28, boxY + 42, 700, 28, palette.brandDark)
  drawText(ctx, appointment.code, x + 28, boxY + 108, 800, 58, palette.brandDark)

  drawText(
    ctx,
    'Presentate 10 minutos antes con tu DNI.',
    x,
    cardY + cardH - 30,
    600,
    30,
    COLORS.ink,
  )

  // Pie institucional; la firma de JSCompany queda en la interfaz, no en el ticket.
  drawFitted(
    ctx,
    brand.info || 'Guardá o mostrá esta imagen en la recepción.',
    cardX,
    TICKET_IMAGE_HEIGHT - 66,
    600,
    cardW,
    26,
    18,
    COLORS.muted,
  )
  if (demoMode) {
    drawText(
      ctx,
      'Proyecto demostrativo · Datos ficticios.',
      cardX,
      TICKET_IMAGE_HEIGHT - 28,
      500,
      24,
      COLORS.muted,
    )
  }
}

function loadLogo(brand: Brand): Promise<HTMLImageElement | null> {
  if (!brand.hasLogo) return Promise.resolve(null)
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = `/api/public/branding/logo?t=${encodeURIComponent(brand.updatedAt ?? '')}`
  })
}

export async function ticketImageBlob(
  appointment: Appointment,
  brand: Brand,
  demoMode: boolean,
): Promise<Blob> {
  const logo = await loadLogo(brand)
  const canvas = document.createElement('canvas')
  canvas.width = TICKET_IMAGE_WIDTH
  canvas.height = TICKET_IMAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo generar la imagen del turno.')

  drawTicket(ctx, appointment, { brand, demoMode, logo })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No se pudo generar la imagen del turno.')
  return blob
}

export async function downloadTicketImage(
  appointment: Appointment,
  brand: Brand,
  demoMode: boolean,
): Promise<void> {
  const blob = await ticketImageBlob(appointment, brand, demoMode)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = ticketImageFilename(appointment.code)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
