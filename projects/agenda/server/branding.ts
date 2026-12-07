import type { Db } from './db'
import { getMeta, nowIso, setMeta } from './db'
import type { Brand } from '../src/shared/types'
import { contrastRatio, isHex } from '../src/shared/color'

export const DEFAULT_PRIMARY = '#0e7490'
export const DEFAULT_SECONDARY = '#a6532f'
export const DEFAULT_OPACITY = 8

export interface BrandDefaults {
  name: string
  info: string
}

export class BrandError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message)
  }
}

export type BrandImageKind = 'logo' | 'watermark'

function opacity(value: string | null): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return DEFAULT_OPACITY
  return Math.max(0, Math.min(100, Math.round(parsed)))
}

export function getBrand(db: Db, defaults: BrandDefaults): Brand {
  return {
    name: getMeta(db, 'brand.name') || defaults.name,
    info: getMeta(db, 'brand.info') || defaults.info,
    primary: getMeta(db, 'brand.primary') || DEFAULT_PRIMARY,
    secondary: getMeta(db, 'brand.secondary') || DEFAULT_SECONDARY,
    watermarkOpacity: opacity(getMeta(db, 'brand.watermark_opacity')),
    hasLogo: Boolean(db.prepare("SELECT 1 FROM branding WHERE key = 'logo'").get()),
    hasWatermark: Boolean(db.prepare("SELECT 1 FROM branding WHERE key = 'watermark'").get()),
    updatedAt: getMeta(db, 'brand.updated_at'),
  }
}

export interface BrandInput {
  name: string
  info: string
  primary: string
  secondary: string
  watermarkOpacity: number
}

function validate(input: BrandInput): BrandInput {
  const name = input.name.trim()
  const info = input.info.trim()
  const primary = input.primary.toLowerCase()
  const secondary = input.secondary.toLowerCase()
  const watermarkOpacity = Math.round(Number(input.watermarkOpacity))
  if (!name) throw new BrandError('El nombre institucional es obligatorio')
  if (name.length > 120) throw new BrandError('El nombre no puede superar 120 caracteres')
  if (info.length > 300) throw new BrandError('La información institucional no puede superar 300 caracteres')
  if (!isHex(primary)) throw new BrandError('El color principal debe ser hexadecimal #RRGGBB')
  if (!isHex(secondary)) throw new BrandError('El color secundario debe ser hexadecimal #RRGGBB')
  if (!Number.isInteger(watermarkOpacity) || watermarkOpacity < 0 || watermarkOpacity > 100) {
    throw new BrandError('La opacidad debe ser un entero entre 0 y 100')
  }
  if (contrastRatio(primary, '#ffffff') < 4.5) {
    throw new BrandError('El color principal no tiene contraste suficiente con blanco (mínimo 4.5:1)')
  }
  if (contrastRatio(secondary, '#ffffff') < 4.5) {
    throw new BrandError('El color secundario no tiene contraste suficiente con blanco (mínimo 4.5:1)')
  }
  return { name, info, primary, secondary, watermarkOpacity }
}

export function setBrand(db: Db, input: BrandInput, defaults: BrandDefaults): Brand {
  const value = validate(input)
  db.transaction(() => {
    setMeta(db, 'brand.name', value.name)
    setMeta(db, 'brand.info', value.info)
    setMeta(db, 'brand.primary', value.primary)
    setMeta(db, 'brand.secondary', value.secondary)
    setMeta(db, 'brand.watermark_opacity', String(value.watermarkOpacity))
    setMeta(db, 'brand.updated_at', nowIso())
  })()
  return getBrand(db, defaults)
}

function pngSize(buffer: Buffer): { width: number; height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (buffer.length < 24 || !signature.every((byte, index) => buffer[index] === byte)) return null
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null
  let index = 2
  while (index + 9 < buffer.length) {
    if (buffer[index] !== 0xff) {
      index += 1
      continue
    }
    const marker = buffer[index + 1]
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      index += 2
      continue
    }
    const length = buffer.readUInt16BE(index + 2)
    if (length < 2 || index + 2 + length > buffer.length) return null
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isStartOfFrame) {
      if (length < 7) return null
      return { height: buffer.readUInt16BE(index + 5), width: buffer.readUInt16BE(index + 7) }
    }
    index += 2 + length
  }
  return null
}

export interface ParsedImage {
  mime: string
  buffer: Buffer
  width: number
  height: number
}

export function parseImageDataUrl(dataUrl: string): ParsedImage {
  const match = /^data:(image\/(?:png|jpeg));base64,([a-zA-Z0-9+/=\s]+)$/.exec(dataUrl.trim())
  if (!match) throw new BrandError('La imagen debe ser PNG o JPEG en base64')
  const mime = match[1]
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  if (!buffer.length) throw new BrandError('La imagen está vacía')
  if (buffer.length > 512 * 1024) throw new BrandError('La imagen no puede superar 512 KB')
  let size: { width: number; height: number } | null
  try {
    size = mime === 'image/png' ? pngSize(buffer) : jpegSize(buffer)
  } catch {
    throw new BrandError('No se pudieron leer las dimensiones de la imagen')
  }
  if (!size) throw new BrandError('No se pudieron leer las dimensiones de la imagen')
  if (size.width < 16 || size.height < 16 || size.width > 2000 || size.height > 2000) {
    throw new BrandError('La imagen debe medir entre 16 y 2000 píxeles por lado')
  }
  return { mime, buffer, width: size.width, height: size.height }
}

export function setBrandImage(db: Db, kind: BrandImageKind, image: ParsedImage): void {
  db.prepare(
    `INSERT INTO branding (key, mime, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(kind, image.mime, image.buffer, nowIso())
  setMeta(db, 'brand.updated_at', nowIso())
}

export function getBrandImage(
  db: Db,
  kind: BrandImageKind,
): { mime: string; data: Buffer; updatedAt: string } | undefined {
  const row = db.prepare('SELECT mime, data, updated_at AS updatedAt FROM branding WHERE key = ?').get(kind) as
    | { mime: string; data: Buffer; updatedAt: string }
    | undefined
  return row
}

export function deleteBrandImage(db: Db, kind: BrandImageKind): boolean {
  const info = db.prepare('DELETE FROM branding WHERE key = ?').run(kind)
  if (info.changes) setMeta(db, 'brand.updated_at', nowIso())
  return Boolean(info.changes)
}
