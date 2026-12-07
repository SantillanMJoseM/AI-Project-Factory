import type { Brand } from './types'
import { brandPalette } from './shared/color'

export function applyBranding(brand: Brand): void {
  const palette = brandPalette(brand.primary, brand.secondary)
  const root = document.documentElement.style
  root.setProperty('--brand', palette.brand)
  root.setProperty('--brand-dark', palette.brandDark)
  root.setProperty('--brand-soft', palette.brandSoft)
  root.setProperty('--accent', palette.accent)
  root.setProperty('--accent-soft', palette.accentSoft)
  root.setProperty('--brand-contrast', palette.onBrand)
  root.setProperty(
    '--watermark-opacity',
    String(Math.max(0, Math.min(100, brand.watermarkOpacity)) / 100),
  )
}

export function versionLabel(version: string): string {
  if (!version || version === 'dev') return 'versión de desarrollo'
  const value = version.replace(/^consultorios-/, '')
  return value.startsWith('v') ? value : `v${value}`
}

export function commitLabel(commit: string): string {
  return commit && commit !== 'local' ? commit : 'commit no disponible'
}

export function logoUrl(brand: Brand): string | null {
  return brand.hasLogo
    ? `/api/public/branding/logo?t=${encodeURIComponent(brand.updatedAt ?? '')}`
    : null
}

export function watermarkUrl(brand: Brand): string | null {
  return brand.hasWatermark
    ? `/api/public/branding/watermark?t=${encodeURIComponent(brand.updatedAt ?? '')}`
    : null
}
