import { describe, expect, it } from 'vitest'
import { brandPalette, contrastRatio, isHex, mixHex } from './color'

describe('color institucional', () => {
  it('valida hexadecimales', () => {
    expect(isHex('#0e7490')).toBe(true)
    expect(isHex('#fff')).toBe(false)
    expect(isHex('azul')).toBe(false)
  })

  it('calcula contraste', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeGreaterThan(20)
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1)
  })

  it('mezcla colores', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('deriva la paleta y el color de texto', () => {
    const palette = brandPalette('#0e7490', '#a6532f')
    expect(palette.brand).toBe('#0e7490')
    expect(palette.onBrand).toBe('#ffffff')
    expect(palette.brandDark).not.toBe(palette.brand)
    expect(palette.brandSoft).not.toBe(palette.brand)
  })
})
