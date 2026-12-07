# 08 — Validación del commit 88b519d

**Fecha:** 2026-12-07.
**Proyecto:** `/home/developer02/projects/AI-Project-Factory/projects/agenda`.
**Commit validado:** `88b519d feat(agenda): seguridad P0, identidad institucional y sistema de diseno`.
**Padre:** `ca8ddf5`.
**Modelo de producto:** una instalación por establecimiento. No es multi-tenant ni multi-institución en una misma base.
**Resultado:** **APROBADO CON OBSERVACIONES**.

---

## 1. Alcance del commit

```text
42 archivos modificados/agregados
Todos dentro de projects/agenda
Ningún archivo fuera de projects/agenda
99 cambios externos del monorepo intactos
projects/agenda limpio después del commit
Tag consultorios-v0.2.0: no existe todavía
```

Verificaciones:

```bash
git show --stat --oneline 88b519d
git show --name-only --format= 88b519d | grep -v '^projects/agenda/'
git status --porcelain | wc -l          # 99
git status --porcelain -- projects/agenda | wc -l  # 0
```

No se modificó código durante esta validación. Se corrigieron documentos
(`05_IDENTIDAD_INSTITUCIONAL.md`, `07_RESULTADOS_QA.md` y `README.md`) para
reflejar el modelo de una instalación por establecimiento, y se agregó este
informe. No se crearon commits.

---

## 2. Seguridad P0

### 2.1 Entropía de códigos

- `server/app.ts:107-116`: `randomBytes(10)` + alfabeto de 32 caracteres.
- Formato `TUR-XXXXXXXXXX`; 10 caracteres aleatorios ≈ 50 bits.
- Seed demo también usa códigos aleatorios (`server/verticals/consultorios.ts:284`).
- Prueba e2e: código `TUR-E85Q2Q3ZJQ` (14 caracteres incluyendo `TUR-`).
- Test: `server/app.test.ts` valida `/^TUR-[A-Z2-9]{10}$/`.

**Resultado: APROBADO.** La enumeración de 1.048.576 combinaciones queda
reemplazada por un espacio de ≈ 1,1 × 10¹⁵.

### 2.2 Rate limiting

- `server/app.ts:310-312`: limitadores de login, escritura y lectura.
- `server/app.ts:303-320`: lectura 60/10 min; escritura 30/10 min.
- Test: 61 lecturas públicas → 429.
- Test: `X-Forwarded-For` distinto no reinicia el límite de login; sexto intento
  → 429.

**Resultado: APROBADO** para una instancia única. Observación O3 sobre memoria.

### 2.3 Información personal

- `GET /api/public/appointments/:code` devuelve nombre enmascarado y teléfono
  vacío (`server/app.ts:431-438`).
- `POST /api/public/appointments/lookup` exige código + últimos 4 dígitos
  (`server/app.ts:440-459`).
- La cancelación exige teléfono (`server/app.ts:461-485`).
- E2E:
  - `GET`: `"Ana P."`, `patientPhone: ""`.
  - lookup con `0000`: 404.
  - lookup con `0101`: 200, `"Ana Pérez"`.
  - cancel con `0101`: 200.

**Resultado: APROBADO.** El teléfono ya no se expone en la consulta pública.

### 2.4 Trust proxy y Host

- `server/app.ts:316-321`: `TRUST_PROXY` explícito; `true` no se acepta como
  configuración abierta.
- `server/app.ts:324-345`: se valida el header `Host` real; no `req.hostname`.
- Test: `Host: evil.example` + `X-Forwarded-Host: agenda...` → 400.
- Test: `Host: agenda...` → 200.
- `install.sh` escribe `TRUST_PROXY=loopback` por defecto.

**Resultado: APROBADO.** Si el proxy no es loopback, debe configurarse su IP/CIDR
(ver observación O6).

### 2.5 Validación CRUD

- `server/validation.ts`: valida nombres, fechas, horas, días, duraciones,
  relaciones y solapamientos.
- `server/app.ts:849-940`: POST/PATCH usan el validador; constraints → 409;
  datos inválidos → 400.
- Tests: `9:00` → 400; rango invertido → 400; superposición → 409; duración 0 →
  400 (POST y PATCH).

**Resultado: APROBADO.** Ya no hay 500 por datos controlables.

### 2.6 Migraciones

- `server/db.ts`: `SCHEMA_VERSION=5`, `PRAGMA user_version`, migraciones 4 y 5.
- Migración 4: índices; migración 5: tabla `branding`.
- Backup previo con `VACUUM INTO` en `data/backups/`.
- Test `server/db.test.ts`: base nueva en versión 5; base existente migrada con
  backup `agenda-pre-migration-*.db`.

**Resultado: APROBADO.** No se ejecutaron migraciones sobre bases reales.

### 2.7 Actualizador

- `update.sh`: verifica raíz Git, remoto exacto y cambios locales; usa
  `git checkout -B` sin `-f`.
- Pruebas simuladas:
  - cambios locales → aborta;
  - monorepo → aborta;
  - remoto incorrecto → aborta.

**Resultado: APROBADO.**

### 2.8 Sesiones, cabeceras y health

- `server/auth.ts`: `hashToken` SHA-256.
- Login guarda hash; `currentUser`, logout y cambio de contraseña hashean.
- `openDb` limpia sesiones vencidas.
- Cabeceras: `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, CSP con
  `frame-ancestors 'none'`; HSTS si `req.secure`.
- `GET /api/health` ejecuta `SELECT 1`; base cerrada → 503.
- Test de headers y test de health con base cerrada.

**Resultado: APROBADO.**

---

## 3. Identidad institucional

### 3.1 Persistencia y aislamiento

- Configuración escalar en `meta`; imágenes en `branding` (BLOB).
- Migración 5 crea `branding`.
- `getBrand`/`setBrand` en `server/branding.ts`.
- A/B probados en **dos bases separadas**:

```text
A: Consultorios San Martín · #0e7490 / #a6532f · opacidad 10
B: Sanatorio del Norte    · #7c3aed / #b45309 · opacidad 18
```

Cada base conserva su identidad. El e2e que cambió A→B en una misma base
temporal fue una comodidad de prueba, no el modelo de producto.

### 3.2 Logo, marca de agua y opacidad

- `PUT /api/admin/branding/logo|watermark` acepta PNG/JPEG base64.
- Validación: 512 KB, 16–2000 px, MIME permitido.
- `GET /api/public/branding/:kind` sirve la imagen con `image/png` y
  `Cache-Control`.
- E2E: logo y watermark cargados; `hasLogo`/`hasWatermark` true; imagen 200.
- Opacidad 0–100 persistida y aplicada por `--watermark-opacity`.

**Resultado: APROBADO.**

### 3.3 Colores y contraste

- `server/branding.ts:53-74`: valida `#RRGGBB` y contraste ≥ 4.5:1 con blanco
  para principal y secundario.
- `src/shared/color.ts`: deriva `brandDark`, `brandSoft`, `onBrand`.
- `applyBranding` setea variables CSS en runtime.
- Test: color blanco → 400; paleta derivada en `src/shared/color.test.ts`.

**Resultado: APROBADO.**

### 3.4 Ticket y textos institucionales

- `src/ticket-image.ts` recibe `brand`, `demoMode` y logo.
- Usa `brand.name`, `brand.info`, colores y logo.
- “Datos ficticios” solo si `demoMode` es true (`src/ticket-image.ts:244-254`).
- No imprime JSCompany; el comentario de la línea 232 no se renderiza.
- `src/ui.tsx:35-43`: JSCompany solo en `DevSignature`.
- `grep JSCompany` en `src`/`server`: solo `DevSignature` y un comentario.
- `grep "Agenda Consultorios"`: solo el default del vertical y un test.
- E2E: `version=0.2.0`, `commit=88b519d` en `/api/config`; el pie usa
  `versionLabel`/`commitLabel`.

**Resultado: APROBADO** con observación O2 (textos largos en PNG).

---

## 4. Sistema de diseño

- Biblioteca nueva: **Lucide React 1.88.0**, única dependencia agregada.
- No hay shadcn/MUI/Radix/Tailwind ni bibliotecas redundantes.
- `npm ls --depth=0` confirma la lista.
- Tokens en `src/styles.css`: colores, tipografía, radios, sombras, estados.
- Componentes reutilizables: `BrandLogo`, `DevSignature`, `StatusBadge`,
  `Modal`, `Field`, `ErrorBox`, `Loading`.
- Modal con foco inicial, trampa de Tab, Escape y restauración (`src/ui.tsx:94-140`).
- Breakpoints 980/640/420; tablas con scroll horizontal.
- Contraste institucional validado; badges con texto además de color.

**Resultado: APROBADO** con la limitación de verificación visual (O7).

---

## 5. Validaciones ejecutadas

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npx vitest run` | **81 tests, 7 archivos, todos pasan** |
| `npm run build` | Pasa |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `bash -n install.sh update.sh` | Sintaxis OK |
| Lint | No hay configuración de ESLint/Prettier |

No se instalaron dependencias, no se modificó código y no se ejecutaron
migraciones sobre bases reales.

---

## 6. Hallazgos y observaciones

### O1 — El tag `consultorios-v0.2.0` no existe todavía

- **Severidad:** MEDIA (entrega/instalación, no código).
- **Ubicación:** `README.md:81,183`; `PROJECT_STATUS.md:3`.
- **Evidencia:** `git tag --list 'consultorios-v0.2.0'` no devuelve nada. El
  README indica `git checkout consultorios-v0.2.0`; ese comando falla hasta
  publicar el tag. `PROJECT_STATUS` ya aclara “preparada, pendiente de publicar”.
- **Recomendación:** publicar el tag/release antes de usar las instrucciones de
  clonado, o indicar temporalmente `main`/el commit `88b519d`.
- **Si no se corrige:** una instalación nueva no puede seguir el README al pie de
  la letra.

### O2 — Textos largos pueden desbordar el PNG del ticket

- **Severidad:** MEDIA.
- **Ubicación:** `src/ticket-image.ts:59-74, 142-150, 232-243`.
- **Evidencia:** `fittedSize` reduce hasta 18/26/30 px, pero no parte ni recorta.
  El nombre institucional admite 120 caracteres y la información 300; un texto
  muy largo puede salir del ancho de 824 px.
- **Recomendación:** envolver en dos líneas o truncar con elipsis; agregar un test
  con nombre/info de longitud máxima.
- **Si no se corrige:** un ticket con nombre largo puede verse cortado.

### O3 — Rate limit en memoria y sin techo de claves

- **Severidad:** MEDIA (residual).
- **Ubicación:** `server/auth.ts:26-55`; `server/app.ts:310-312`.
- **Evidencia:** `LoginLimiter` usa un `Map` por proceso; se reinicia al reiniciar
  y no se comparte entre instancias. No limita la cantidad de claves.
- **Recomendación:** para una sola instancia es aceptable; si se escala, mover el
  límite al proxy o a un store compartido y limpiar claves inactivas.
- **Si no se corrige:** un atacante con muchas IP/usuarios puede hacer crecer el
  mapa o reiniciar el límite reiniciando el proceso.

### O4 — No hay token CSRF explícito

- **Severidad:** MEDIA.
- **Ubicación:** `server/app.ts:252-265`.
- **Evidencia:** el chequeo de `Origin` solo corre si el header existe; las
  mutaciones admin se apoyan en `SameSite=Lax` y esa validación.
- **Recomendación:** exigir `Origin`/`Referer` válidos o un token CSRF para
  mutaciones admin; documentar la decisión.
- **Si no se corrige:** riesgo bajo pero real si se relaja la cookie o se comparte
  dominio con otro servicio.

### O5 — El parser JPEG no exige longitud mínima del segmento SOF

- **Severidad:** BAJA.
- **Ubicación:** `server/branding.ts:95-118`.
- **Evidencia:** para un SOF, lee `height`/`width` sin comprobar que el segmento
  tenga al menos 7–8 bytes. Un JPEG malformado con longitud corta y bytes
  suficientes puede devolver dimensiones incorrectas. El caso de 6 bytes probado
  devuelve 400, no 500.
- **Recomendación:** validar `length >= 7` antes de leer y envolver el parser en
  `try/catch` para devolver 400.
- **Si no se corrige:** una imagen malformada podría aceptarse con dimensiones
  basura; no es ejecución de código.

### O6 — `TRUST_PROXY=true` se interpreta como `false`

- **Severidad:** BAJA.
- **Ubicación:** `server/app.ts:316-321`.
- **Evidencia:** solo se aceptan valores explícitos (`loopback`, IP/CIDR, número).
  `true` cae en `false`.
- **Recomendación:** documentar que `true` no es válido y usar la IP/CIDR del
  proxy; el README ya lo indica.
- **Si no se corrige:** un operador que copie `TRUST_PROXY=true` de otro proyecto
  no obtendrá el comportamiento esperado, pero falla del lado seguro.

### O7 — Sin verificación visual en navegador ni Docker real

- **Severidad:** MEDIA (limitación de validación, no defecto de código).
- **Evidencia:** el host no tiene bibliotecas de Chromium ni daemon Docker. Se
  validaron build, tipos, tests, API y render PNG; no se vio la UI en un navegador
  real.
- **Recomendación:** ejecutar una pasada visual desktop/tablet/móvil y un
  `docker compose up --build` en un host con daemon antes de producción.
- **Si no se corrige:** pueden aparecer detalles de espaciado, foco o responsive
  no detectados por tests.

### O8 — El circuito de estados sigue sin máquina de transiciones

- **Severidad:** MEDIA (residual, fuera del alcance P0/P1 de esta fase).
- **Ubicación:** `src/admin/AppointmentDetail.tsx` y `server/app.ts:704-712`.
- **Evidencia:** el admin puede elegir cualquier estado; el servidor solo valida
  coherencia con la fecha.
- **Recomendación:** definir transiciones permitidas y acciones guiadas en una
  fase posterior.
- **Si no se corrige:** un cambio accidental puede dejar un historial
  inconsistente.

---

## 7. Veredicto

**APROBADO CON OBSERVACIONES.**

Los P0 de seguridad y la identidad institucional están implementados y
verificados con tests, e2e y pruebas de persistencia. El commit no toca archivos
fuera de `projects/agenda` y los 99 cambios externos siguen intactos.

Las observaciones no bloquean la aprobación técnica del commit, pero deben
resolverse antes de una entrega de producción:

1. Publicar el tag `consultorios-v0.2.0` o ajustar el README (O1).
2. Envolver/truncar textos largos del PNG (O2).
3. Definir rate limit compartido si se escala y CSRF explícito (O3/O4).
4. Validar la UI en navegador y el contenedor en un host con Docker (O7).
5. Planificar la máquina de estados (O8).

No se realizaron despliegues, migraciones reales, commits ni cambios de código
durante esta validación.
