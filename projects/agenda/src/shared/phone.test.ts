import { describe, expect, it } from 'vitest'
import {
  ARGENTINE_NATIONAL_LENGTH,
  isCompleteArgentinePhone,
  normalizeArgentinePhone,
  sameArgentinePhone,
} from './phone'

describe('teléfonos argentinos', () => {
  it('normaliza el mismo número en formatos internacionales y nacionales', () => {
    const expected = '3854067129'
    for (const value of [
      '+543854067129',
      '+54 385 406 7129',
      '3854067129',
      '385-406-7129',
      '+54 9 385 406 7129',
      '0 385 406 7129',
      '0054 385 406 7129',
    ]) {
      expect(normalizeArgentinePhone(value), value).toBe(expected)
    }
  })

  it('compara sin importar el formato', () => {
    expect(sameArgentinePhone('+543854067129', '3854067129')).toBe(true)
    expect(sameArgentinePhone('+54 385 406 7129', '385-406-7129')).toBe(true)
    expect(sameArgentinePhone('+543854067129', '+543854067129')).toBe(true)
    expect(sameArgentinePhone('+54 9 385 406 7129', '3854067129')).toBe(true)
    expect(sameArgentinePhone('0 385 406 7129', '+543854067129')).toBe(true)
  })

  it('no acepta números distintos, parciales ni vacíos', () => {
    expect(sameArgentinePhone('+543854067129', '3854067000')).toBe(false)
    expect(sameArgentinePhone('+543854067129', '4067129')).toBe(false)
    expect(sameArgentinePhone('+543854067129', '385406712')).toBe(false)
    expect(sameArgentinePhone('+543854067129', '38540671290')).toBe(false)
    expect(sameArgentinePhone('+543854067129', '')).toBe(false)
    expect(sameArgentinePhone('', '3854067129')).toBe(false)
  })

  it('no produce colisiones entre números distintos', () => {
    expect(sameArgentinePhone('+54 385 406 7129', '+54 385 406 7130')).toBe(false)
    expect(sameArgentinePhone('+54 11 1234 5678', '+54 9 11 1234 5679')).toBe(false)
  })

  it('exige exactamente 10 dígitos nacionales', () => {
    expect(ARGENTINE_NATIONAL_LENGTH).toBe(10)
    expect(isCompleteArgentinePhone('+54 385 406 7129')).toBe(true)
    expect(isCompleteArgentinePhone('0385 406 7129')).toBe(true)
    expect(isCompleteArgentinePhone('4067129')).toBe(false)
    expect(isCompleteArgentinePhone('385406712')).toBe(false)
    expect(isCompleteArgentinePhone('38540671290')).toBe(false)
    expect(isCompleteArgentinePhone('')).toBe(false)
  })

  it('no inventa un 9 si el número almacenado no lo tiene', () => {
    expect(normalizeArgentinePhone('+543854067129')).toBe('3854067129')
    expect(normalizeArgentinePhone('+54 9 385 406 7129')).toBe('3854067129')
  })
})
