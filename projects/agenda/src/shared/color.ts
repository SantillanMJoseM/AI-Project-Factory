export function isHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

function rgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ]
}

function channel(value: number): number {
  const normalized = value / 255
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

/** Mezcla dos colores hex; weight es la proporción del segundo color (0–1). */
export function mixHex(base: string, other: string, weight: number): string {
  const [r1, g1, b1] = rgb(base)
  const [r2, g2, b2] = rgb(other)
  const mix = (a: number, b: number) => Math.round(a + (b - a) * weight)
  return `#${[mix(r1, r2), mix(g1, g2), mix(b1, b2)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`
}

export interface BrandPalette {
  brand: string
  brandDark: string
  brandSoft: string
  accent: string
  accentSoft: string
  onBrand: string
}

export function brandPalette(primary: string, secondary: string): BrandPalette {
  const safePrimary = isHex(primary) ? primary : '#0e7490'
  const safeSecondary = isHex(secondary) ? secondary : '#a6532f'
  return {
    brand: safePrimary,
    brandDark: mixHex(safePrimary, '#000000', 0.24),
    brandSoft: mixHex(safePrimary, '#ffffff', 0.9),
    accent: safeSecondary,
    accentSoft: mixHex(safeSecondary, '#ffffff', 0.9),
    onBrand: contrastRatio(safePrimary, '#ffffff') >= 4.5 ? '#ffffff' : '#111827',
  }
}
