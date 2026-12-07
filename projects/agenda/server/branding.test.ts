import { describe, expect, it } from 'vitest'
import { BrandError, parseImageDataUrl } from './branding'

const PNG_16 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAuSURBVDiNY+QrmfCfgQLARInmwWEAC7rAx+58vBr4SydS1wWjBgwGAxhH8wIDAIexB0PhWFJnAAAAAElFTkSuQmCC'

describe('imágenes institucionales', () => {
  it('acepta un PNG de 16×16', () => {
    const image = parseImageDataUrl(`data:image/png;base64,${PNG_16}`)
    expect(image.mime).toBe('image/png')
    expect(image.width).toBe(16)
    expect(image.height).toBe(16)
  })

  it('rechaza SVG y formatos no permitidos', () => {
    expect(() => parseImageDataUrl('data:image/svg+xml;base64,PHN2Zy8+')).toThrow(BrandError)
  })

  it('rechaza un JPEG truncado', () => {
    const truncated = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x02]).toString('base64')
    expect(() => parseImageDataUrl(`data:image/jpeg;base64,${truncated}`)).toThrow(BrandError)
  })

  it('rechaza un SOF con longitud menor a la mínima', () => {
    const malformed = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]).toString('base64')
    expect(() => parseImageDataUrl(`data:image/jpeg;base64,${malformed}`)).toThrow(BrandError)
  })

  it('rechaza dimensiones fuera del rango', () => {
    const buffer = Buffer.from(PNG_16, 'base64')
    buffer.writeUInt32BE(8, 16)
    buffer.writeUInt32BE(8, 20)
    expect(() =>
      parseImageDataUrl(`data:image/png;base64,${buffer.toString('base64')}`),
    ).toThrow(BrandError)
  })
})
