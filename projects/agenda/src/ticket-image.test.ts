import { describe, expect, it } from 'vitest'
import { ticketDateLabel, ticketImageFilename, wrapText } from './ticket-image'

describe('imagen del turno', () => {
  it('usa un nombre de archivo estable', () => {
    expect(ticketImageFilename('TUR-7K2M')).toBe('turno-TUR-7K2M.png')
  })

  it('escribe la fecha completa en mayúsculas', () => {
    expect(ticketDateLabel('2026-12-08')).toBe('MARTES 8 DE DICIEMBRE')
  })

  it('parte un nombre institucional de 120 caracteres sin desbordar', () => {
    const ctx = {
      font: '',
      measureText: (text: string) => ({ width: text.length * 10 }),
    } as unknown as CanvasRenderingContext2D
    const lines = wrapText(ctx, 'A'.repeat(120), 700, 30, 300)
    expect(lines.length).toBe(4)
    expect(lines.every((line) => line.length <= 30)).toBe(true)
  })
})
