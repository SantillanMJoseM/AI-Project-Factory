import { useEffect, useState, type ChangeEvent, type CSSProperties } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { ApiError, api } from '../api'
import type { Brand, Config } from '../types'
import { ErrorBox, Field, BrandMark } from '../ui'
import { logoUrl, watermarkUrl } from '../branding'
import { contrastRatio, isHex } from '../shared/color'

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'))
    reader.readAsDataURL(file)
  })
}

function imageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => reject(new Error('La imagen no es válida'))
    image.src = dataUrl
  })
}

export function InstitutionalIdentity({
  config,
  onSaved,
}: {
  config: Config
  onSaved: () => Promise<void>
}) {
  const [name, setName] = useState(config.brand.name)
  const [info, setInfo] = useState(config.brand.info)
  const [primary, setPrimary] = useState(config.brand.primary)
  const [secondary, setSecondary] = useState(config.brand.secondary)
  const [opacity, setOpacity] = useState(config.brand.watermarkOpacity)
  const [logoData, setLogoData] = useState<string | null>(null)
  const [watermarkData, setWatermarkData] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(config.brand.name)
    setInfo(config.brand.info)
    setPrimary(config.brand.primary)
    setSecondary(config.brand.secondary)
    setOpacity(config.brand.watermarkOpacity)
    setLogoData(null)
    setWatermarkData(null)
    setError(null)
  }, [config.brand])

  const logoPreview = logoData ?? (config.brand.hasLogo ? logoUrl(config.brand) : null)
  const watermarkPreview =
    watermarkData ?? (config.brand.hasWatermark ? watermarkUrl(config.brand) : null)

  async function chooseImage(event: ChangeEvent<HTMLInputElement>, kind: 'logo' | 'watermark') {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setSaved(null)
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setError('La imagen debe ser PNG o JPEG.')
      return
    }
    if (file.size > 512 * 1024) {
      setError('La imagen no puede superar 512 KB.')
      return
    }
    try {
      const dataUrl = await fileToDataUrl(file)
      const size = await imageDimensions(dataUrl)
      if (size.width < 16 || size.height < 16 || size.width > 2000 || size.height > 2000) {
        setError('La imagen debe medir entre 16 y 2000 píxeles por lado.')
        return
      }
      if (kind === 'logo') setLogoData(dataUrl)
      else setWatermarkData(dataUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer la imagen.')
    }
  }

  async function save() {
    setError(null)
    setSaved(null)
    if (!name.trim()) {
      setError('El nombre institucional es obligatorio.')
      return
    }
    if (!isHex(primary) || !isHex(secondary)) {
      setError('Los colores deben ser hexadecimales #RRGGBB.')
      return
    }
    if (contrastRatio(primary, '#ffffff') < 4.5 || contrastRatio(secondary, '#ffffff') < 4.5) {
      setError('Los colores deben tener contraste suficiente con blanco (mínimo 4.5:1).')
      return
    }
    if (opacity < 0 || opacity > 100) {
      setError('La opacidad debe estar entre 0 y 100.')
      return
    }
    setBusy(true)
    try {
      await api.put<Brand>('/api/admin/branding', {
        name,
        info,
        primary,
        secondary,
        watermarkOpacity: opacity,
      })
      if (logoData) await api.put<Brand>('/api/admin/branding/logo', { dataUrl: logoData })
      if (watermarkData) await api.put<Brand>('/api/admin/branding/watermark', { dataUrl: watermarkData })
      await onSaved()
      setSaved('Identidad institucional actualizada.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la identidad.')
    } finally {
      setBusy(false)
    }
  }

  async function removeImage(kind: 'logo' | 'watermark') {
    if (!window.confirm(`¿Eliminar ${kind === 'logo' ? 'el logotipo' : 'la marca de agua'}?`)) return
    setError(null)
    setSaved(null)
    setBusy(true)
    try {
      await api.delete<Brand>(`/api/admin/branding/${kind}`)
      if (kind === 'logo') setLogoData(null)
      else setWatermarkData(null)
      await onSaved()
      setSaved(kind === 'logo' ? 'Logotipo eliminado.' : 'Marca de agua eliminada.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar la imagen.')
    } finally {
      setBusy(false)
    }
  }

  const previewStyle = {
    '--preview-brand': primary,
    '--preview-accent': secondary,
    '--preview-opacity': opacity / 100,
  } as CSSProperties

  return (
    <div className="stack">
      <div>
        <h1>Identidad institucional</h1>
        <p className="muted">
          Nombre, logotipo, marca de agua y colores del establecimiento. Los cambios se aplican sin
          recompilar y se guardan en la base.
        </p>
      </div>

      <div className="grid-2 identity-layout">
        <section className="card stack">
          <h2>Datos del establecimiento</h2>
          <ErrorBox error={error} />
          {saved && <p className="notice">{saved}</p>}

          <Field label="Nombre del sanatorio o consultorio">
            <input
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="Consultorios San Martín"
            />
          </Field>

          <Field label="Información institucional" hint="Dirección, teléfono, horarios o mensaje breve.">
            <textarea
              rows={3}
              maxLength={300}
              value={info}
              onChange={(event) => setInfo(event.target.value)}
              placeholder="Av. San Martín 123 · Tel. 555-0100"
            />
          </Field>

          <div className="form-grid">
            <Field label="Color principal">
              <div className="color-field">
                <input type="color" value={primary} onChange={(event) => setPrimary(event.target.value)} />
                <code>{primary}</code>
              </div>
            </Field>
            <Field label="Color secundario">
              <div className="color-field">
                <input type="color" value={secondary} onChange={(event) => setSecondary(event.target.value)} />
                <code>{secondary}</code>
              </div>
            </Field>
          </div>

          <Field label={`Opacidad de la marca de agua: ${opacity}%`}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={opacity}
              onChange={(event) => setOpacity(Number(event.target.value))}
            />
          </Field>

          <div className="form-grid">
            <div className="file-field">
              <span>Logotipo</span>
              <p className="muted small">PNG o JPEG, hasta 512 KB y 2000 px por lado.</p>
              {logoPreview ? (
                <div className="image-preview">
                  <img src={logoPreview} alt="Vista previa del logotipo" />
                  <button className="button ghost small" type="button" onClick={() => removeImage('logo')} disabled={busy}>
                    <Trash2 size={15} aria-hidden="true" />
                    Eliminar
                  </button>
                </div>
              ) : (
                <p className="muted small">Sin logotipo configurado.</p>
              )}
              <label
                className="button small file-button"
                tabIndex={0}
                role="button"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    event.currentTarget.querySelector('input')?.click()
                  }
                }}
              >
                <ImagePlus size={15} aria-hidden="true" />
                {logoPreview ? 'Reemplazar logotipo' : 'Subir logotipo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => chooseImage(event, 'logo')}
                  hidden
                />
              </label>
            </div>

            <div className="file-field">
              <span>Marca de agua</span>
              <p className="muted small">Se muestra detrás del contenido, sin tapar formularios.</p>
              {watermarkPreview ? (
                <div className="image-preview">
                  <img src={watermarkPreview} alt="Vista previa de la marca de agua" />
                  <button className="button ghost small" type="button" onClick={() => removeImage('watermark')} disabled={busy}>
                    <Trash2 size={15} aria-hidden="true" />
                    Eliminar
                  </button>
                </div>
              ) : (
                <p className="muted small">Sin marca de agua configurada.</p>
              )}
              <label
                className="button small file-button"
                tabIndex={0}
                role="button"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    event.currentTarget.querySelector('input')?.click()
                  }
                }}
              >
                <ImagePlus size={15} aria-hidden="true" />
                {watermarkPreview ? 'Reemplazar marca' : 'Subir marca de agua'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => chooseImage(event, 'watermark')}
                  hidden
                />
              </label>
            </div>
          </div>

          <div className="actions">
            <button className="button primary" type="button" onClick={save} disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar identidad'}
            </button>
          </div>
        </section>

        <aside className="card identity-preview-card">
          <h2>Vista previa</h2>
          <p className="muted small">Así se verá la cabecera y el acento institucional.</p>
          <div className="identity-preview" style={previewStyle}>
            {watermarkPreview && (
              <img className="identity-preview-watermark" src={watermarkPreview} alt="" aria-hidden="true" />
            )}
            <header className="identity-preview-head">
              {logoPreview ? <img className="identity-preview-logo" src={logoPreview} alt="" /> : <BrandMark />}
              <div>
                <strong>{name || 'Nombre institucional'}</strong>
                <small>{info || 'Información institucional'}</small>
              </div>
            </header>
            <div className="identity-preview-body">
              <p className="eyebrow">Turnos online</p>
              <h3>Reservá tu turno</h3>
              <p>Elegí profesional, fecha y horario.</p>
              <span className="button primary">Reservar turno</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
