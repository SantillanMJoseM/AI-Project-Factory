# 05 — Identidad institucional

**Fecha:** 2026-12-07.
**Objetivo:** que el mismo software pueda presentarse como cualquier sanatorio,
clínica o consultorio, sin quedar asociado permanentemente a JSCompany.

---

## 1. Qué se puede configurar

En el panel, pestaña **Identidad**:

| Campo | Límite / validación |
|---|---|
| Nombre del establecimiento | 1–120 caracteres, obligatorio |
| Información complementaria | hasta 300 caracteres |
| Logotipo | PNG/JPEG, hasta 512 KB, 16–2000 px por lado |
| Marca de agua | PNG/JPEG, hasta 512 KB, 16–2000 px por lado |
| Opacidad de marca de agua | entero 0–100 |
| Color principal | `#RRGGBB`, contraste ≥ 4.5:1 con blanco |
| Color secundario | `#RRGGBB`, contraste ≥ 4.5:1 con blanco |

La vista previa muestra cabecera, nombre, logotipo, marca de agua, color
principal y secundario antes de guardar.

---

## 2. Persistencia

No se creó una tabla de settings duplicada. Se usa:

### `meta` (clave/valor)

- `brand.name`
- `brand.info`
- `brand.primary`
- `brand.secondary`
- `brand.watermark_opacity`
- `brand.updated_at`

### `branding` (BLOB)

Migración 5:

```sql
CREATE TABLE IF NOT EXISTS branding (
  key TEXT PRIMARY KEY CHECK (key IN ('logo', 'watermark')),
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL
);
```

Ventajas:

- el backup SQLite ya incluye las imágenes;
- no hay rutas de archivos que se rompan al mover `./data`;
- no se expone el sistema de archivos;
- la configuración sobrevive a demo resets y actualizaciones.

La configuración escalar se lee con `getBrand` y se escribe con `setBrand` en
`server/branding.ts`.

---

## 3. API

### Público

- `GET /api/config` → `brand` con nombre, info, colores, opacidad y flags
  `hasLogo`/`hasWatermark`. No incluye los BLOB.
- `GET /api/public/branding/logo` → imagen con `Content-Type` y
  `Cache-Control: public, max-age=300`.
- `GET /api/public/branding/watermark` → ídem.

### Administración (requiere sesión)

- `GET /api/admin/branding` → configuración actual.
- `PUT /api/admin/branding` → nombre, info, colores y opacidad.
- `PUT /api/admin/branding/logo` → `{ dataUrl: "data:image/png;base64,..." }`.
- `PUT /api/admin/branding/watermark` → ídem.
- `DELETE /api/admin/branding/logo|watermark` → elimina la imagen.

Cada cambio se registra en `audit_log` con actor, tipo de cambio y, para
imágenes, MIME y dimensiones.

---

## 4. Validación de imágenes

`server/branding.ts`:

- acepta solo `image/png` y `image/jpeg` (no SVG, para evitar XSS);
- límite de 512 KB;
- decodifica base64;
- lee dimensiones reales del PNG (IHDR) o JPEG (SOF);
- exige 16–2000 px por lado;
- el navegador valida también tipo, tamaño y dimensiones antes de subir.

Si la imagen no cumple, devuelve 400 con un mensaje claro. No se guarda nada.

---

## 5. Aplicación en la interfaz

### Colores

`src/branding.ts` + `src/shared/color.ts`:

- `applyBranding(brand)` setea `--brand`, `--brand-dark`, `--brand-soft`,
  `--accent`, `--accent-soft`, `--brand-contrast` y `--watermark-opacity` en
  `document.documentElement`.
- Los colores se derivan de primary/secondary; no hace falta recompilar.
- El contraste se valida en el servidor y en la vista previa.

### Cabecera y marca

- `BrandLogo` muestra el logotipo si existe; si no, un ícono neutral de
  calendario (Lucide).
- El nombre visible es `config.brand.name`; ya no se hardcodea
  “Agenda Consultorios” en el ticket.
- `config.brand.info` se usa como bajada y en la tarjeta de información.

### Marca de agua

- Se muestra en el sitio público como `<img class="site-watermark">`.
- `position: fixed`, centrada, `object-fit: contain`, `pointer-events: none`.
- Opacidad desde la configuración; por defecto 8 %.
- Queda detrás del contenido (`z-index: 0`); header, main y footer tienen
  `z-index` superior.
- Las tarjetas tienen fondo opaco, así que no tapa formularios.
- En móvil se reduce a `62vw`; no se usa como fondo obligatorio.

### Ticket

- `src/ticket-image.ts` recibe `brand`, `demoMode` y un logo opcional.
- Usa el nombre, colores y logo del establecimiento.
- Si `demoMode` es falso, no imprime “Datos ficticios”.
- No imprime JSCompany como institución.
- Si hay logo, lo carga desde `/api/public/branding/logo` y lo dibuja en el
  canvas; si falla, sigue sin logo.
- El ticket en pantalla usa el mismo nombre y logotipo.

### Firma JSCompany

- Solo en el pie.
- Formato: `Desarrollado por JSCompany | v0.2.0 | Commit abc1234`.
- Versión desde `VERSION`/`APP_VERSION`; commit desde `GIT_COMMIT`.
- Si el commit no está disponible: “commit no disponible”.
- No aparece en cabecera, login, ticket ni como nombre de institución.

---

## 6. Escenarios de validación

El modelo es **una instalación por establecimiento**. Cada sanatorio o consultorio
tiene su propia base `data/agenda.db`, su propio `.env`, su dominio y sus
backups. No hay multi-tenant ni varias instituciones en una misma base.

### Escenario A — Consultorios San Martín

En una instancia nueva:

1. Ingresar a **Identidad**.
2. Nombre: `Consultorios San Martín`.
3. Info: `Av. San Martín 123 · Tel. 555-0100`.
4. Color principal: `#0e7490`; secundario: `#a6532f`.
5. Subir un logo PNG y una marca de agua; opacidad 12 %.
6. Guardar y recargar.
7. Verificar cabecera, formulario, ticket y PNG con ese nombre; JSCompany solo
   en el pie.

### Escenario B — Sanatorio del Norte

En **otra instancia**, con otra base y otro `.env`:

1. Nombre: `Sanatorio del Norte`.
2. Color principal: `#7c3aed`; secundario: `#b45309`.
3. Logo y marca de agua distintos.
4. Verificar que el ticket y la UI usan esa identidad.
5. Confirmar que la instancia A no cambia: son bases separadas.

Ambos escenarios comparten el mismo código, pero no la base ni la configuración.
La identidad se guarda por instalación; no se comparte entre establecimientos.

---

## 7. Pruebas

`server/app.test.ts`:

- PUT de identidad con nombre/colores/opacidad → 200 y persistencia.
- Logo PNG 16×16 → 200, `hasLogo=true`.
- `GET /api/public/branding/logo` → 200, `image/png`.
- `GET /api/config` refleja el nombre y `hasLogo`.
- DELETE de logo → `hasLogo=false`.
- Color principal blanco → 400 por contraste.
- SVG → 400 por formato.

Render manual del PNG:

- `ticket-brand.png` con “Consultorios San Martín”, modo real, sin “Datos
  ficticios”.
- `ticket-demo.png` con “Sanatorio del Norte”, colores distintos y aviso demo.

---

## 8. Archivos

- `server/branding.ts`
- `server/app.ts` (rutas y config)
- `server/db.ts` (migración 5)
- `src/branding.ts`
- `src/shared/color.ts`
- `src/shared/types.ts` (`Brand`)
- `src/types.ts` (`Config.brand`)
- `src/admin/InstitutionalIdentity.tsx`
- `src/admin/AdminApp.tsx`
- `src/admin/Login.tsx`
- `src/public/BookingPage.tsx`
- `src/ticket-image.ts`
- `src/ui.tsx`
- `src/styles.css`
- `src/App.tsx`
- `README.md`

---

## 9. Pendientes y límites

- La vista previa y el responsive no se probaron en navegador real por falta de
  bibliotecas del sistema; se validó build, tipos, API y render PNG.
- La marca de agua es una imagen; no se genera un patrón repetido.
- No hay recorte/encuadre de logo; se respeta la relación de aspecto.
- No hay historial de versiones de identidad; solo el valor actual y auditoría.
- El logo en el ticket depende de que la imagen cargue en el navegador; si falla,
  el ticket sigue siendo válido sin logo.
