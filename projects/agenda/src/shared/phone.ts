/**
 * Normaliza un teléfono argentino para comparación, sin modificar el dato
 * almacenado. Acepta formato internacional +54, nacional, y elimina el
 * marcador móvil 9 y el prefijo nacional 0 solo cuando están después del país.
 */
export function digitsOnly(value: string): string {
  return String(value ?? '').replace(/\D/g, '')
}

export function normalizeArgentinePhone(value: string): string {
  let digits = digitsOnly(value)
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('54')) {
    digits = digits.slice(2)
    if (digits.startsWith('9')) digits = digits.slice(1)
  }
  if (digits.startsWith('0')) digits = digits.slice(1)
  return digits
}

export const ARGENTINE_NATIONAL_LENGTH = 10

export function isCompleteArgentinePhone(value: string): boolean {
  return normalizeArgentinePhone(value).length === ARGENTINE_NATIONAL_LENGTH
}

export function sameArgentinePhone(left: string, right: string): boolean {
  const a = normalizeArgentinePhone(left)
  const b = normalizeArgentinePhone(right)
  return a.length === ARGENTINE_NATIONAL_LENGTH && a === b
}
