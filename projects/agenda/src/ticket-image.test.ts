import { describe, expect, it } from 'vitest'
import { ticketDateLabel, ticketImageFilename } from './ticket-image'

describe('imagen del turno', () => {
  it('usa un nombre de archivo estable', () => {
    expect(ticketImageFilename('TUR-7K2M')).toBe('turno-TUR-7K2M.png')
  })

  it('escribe la fecha completa en mayúsculas', () => {
    expect(ticketDateLabel('2026-12-08')).toBe('MARTES 8 DE DICIEMBRE')
  })
})
