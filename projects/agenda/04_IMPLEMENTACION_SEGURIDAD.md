# 04 — Implementación de seguridad (P0)

**Fecha:** 2026-12-07.
**Alcance:** `projects/agenda`. No se tocaron los cambios externos del monorepo.
**Estado:** P0 implementado y probado con tests automatizados. Sin despliegue.

---

## 1. Resumen de cambios

| P0 | Estado | Evidencia |
|---|---|---|
| Entropía y enumeración de códigos | Resuelto | 10 caracteres, consulta con teléfono, rate limit |
| Exposición de nombre/teléfono | Resuelto | `GET` enmascarado; `POST /lookup` con teléfono |
| Rate limiting de lectura | Resuelto | 60 lecturas / 10 min por IP |
| Trust proxy abierto | Resuelto | `TRUST_PROXY` explícito, `loopback` por defecto |
| Host/headers reenviados | Resuelto | Se valida el header `Host` real |
| Actualizador destructivo | Resuelto | Verifica raíz Git, remoto y cambios locales |
| Validación CRUD | Resuelto | `server/validation.ts`, 400/409 |
| Migraciones | Resuelto | `PRAGMA user_version`, backup previo |
| Sesiones | Mejorado | SHA-256 y limpieza de vencidas |
| Cabeceras/CSP | Resuelto | Headers y CSP en Express |
| Contenedor root | Resuelto | UID 1000 si se instala como root |
| Healthcheck real | Resuelto | `SELECT 1` y 503 si falla |

---

## 2. Código de turno y consulta pública

### Cambios

- `server/app.ts:107-116`: el código nuevo usa `randomBytes(10)` y el alfabeto
  de 32 caracteres. Resultado: `TUR-XXXXXXXXXX` (≈50 bits).
- `server/app.ts:107-140`: `phoneMatches` compara los últimos 4 dígitos;
  `maskName` deja “Ana P.”; `publicAppointment` elimina teléfono y notas.
- `server/app.ts:431-438`: `GET /api/public/appointments/:code` ahora pasa por
  `rateLimitReads` y devuelve la vista enmascarada.
- `server/app.ts:440-459`: nuevo `POST /api/public/appointments/lookup` con
  código + teléfono; devuelve el nombre completo solo si el teléfono coincide.
- `server/app.ts:461-485`: la cancelación exige teléfono; un código correcto con
  teléfono incorrecto devuelve 404 para no confirmar la existencia del turno.
- `server/app.ts:303-320`: `readLimiter` de 60 lecturas por 10 minutos.
- `server/verticals/consultorios.ts:284`: los códigos del seed también son
  aleatorios (10 hex), no secuenciales.
- `src/public/BookingPage.tsx`: el formulario de consulta pide código y últimos
  4 dígitos; la cancelación envía el teléfono.
- `src/public/BookingPage.tsx`: la vista pública ya no muestra el teléfono.

### Compatibilidad

Los códigos viejos de 4 caracteres siguen existiendo en bases existentes. Se
pueden consultar o cancelar si el paciente aporta los últimos 4 dígitos del
teléfono. No se migran códigos ni se reescriben turnos.

### Pruebas

- `server/app.test.ts`:
  - código nuevo con formato `TUR-[A-Z2-9]{10}`;
  - `GET` enmascarado y sin teléfono;
  - lookup correcto con `9999`;
  - lookup/cancelación con teléfono incorrecto → 404;
  - 61 lecturas → 429;
  - `X-Forwarded-For` no reinicia el límite de login.

---

## 3. Trust proxy y Host

### Cambios

- `server/app.ts:242-250`: `TRUST_PROXY` explícito. Valores aceptados:
  `loopback`, IP/CIDR, número de hops. `true` no se acepta como configuración
  abierta; se trata como `false`.
- `server/app.ts:247`: la allowlist usa `req.headers.host`, no
  `req.hostname`, para que `X-Forwarded-Host` no la evada.
- `server/app.ts:255`: la comparación de `Origin` usa el Host real.
- `server/app.ts:304,489`: los limitadores usan `req.ip`; con `loopback` solo se
  confía en el proxy local.
- `install.sh`: escribe `TRUST_PROXY=loopback` por defecto y lo conserva en
  actualizaciones.
- `.env.example`, `docker-compose.yml` y `README.md` documentan la variable.
- `normalizeHost` ahora entiende IPv6 entre corchetes.

### Pruebas

- `server/app.test.ts` “uses the raw Host header, not X-Forwarded-Host”:
  `Host: evil.example` + `X-Forwarded-Host: agenda...` → 400;
  `Host: agenda...` → 200.
- “does not let X-Forwarded-For reset the login limit”: 5 fallos con IPs
  falsas distintas y el sexto → 429.

### Nota de despliegue

`loopback` funciona si el túnel/proxy corre en el mismo host. Si el proxy está
en otro contenedor o host, hay que poner su IP/CIDR en `TRUST_PROXY`. No usar
`1` en una instalación expuesta directamente.

---

## 4. Actualizador seguro

`update.sh` ahora:

1. Obtiene la raíz Git con `git rev-parse --show-toplevel`.
2. Aborta si la raíz no es la carpeta del script (monorepo).
3. Aborta si `origin` no es exactamente
   `https://github.com/SantillanMJoseM/agenda[.git]` o su equivalente SSH.
4. Aborta si hay cambios locales versionados (`git diff` o `git diff --cached`).
5. Usa `git checkout -B main origin/main` sin `-f`.

Probado con tres repositorios simulados:

- repo con cambios locales → aborta;
- subcarpeta de monorepo → aborta;
- remoto distinto → aborta.

No se ejecutó un update real contra GitHub para no desplegar.

---

## 5. Validación administrativa

Nuevo `server/validation.ts` con validación por recurso:

| Recurso | Validaciones |
|---|---|
| locations | nombre y dirección obligatorios; teléfono opcional con largo máximo |
| rooms | sede existente; nombre obligatorio |
| categories | nombre; color `#RRGGBB` |
| professionals | especialidad y sede existentes; nombre |
| services | profesional existente; duración 5–240 |
| schedules | profesional, día 0–6, `HH:mm`, `start < end`, sin superposición |
| exceptions | profesional opcional existente, fechas ISO, `from <= to`, tipo válido |

- `server/app.ts:849-940`: POST/PATCH usan el validador, convierten
  `SQLITE_CONSTRAINT` en 409 y devuelven 400 para datos inválidos.
- `src/shared/logic.ts:62-76`: `generateSlots` deduplica slots de bloques
  superpuestos.
- `src/admin/Settings.tsx` sigue mostrando el error de la API; ya no recibe 500
  por datos controlables.

Pruebas:

- horario `9:00` → 400;
- horario invertido → 400;
- superposición con la agenda existente → 409;
- duración 0 en POST y PATCH → 400.

---

## 6. Migraciones

`server/db.ts` incorpora:

- `SCHEMA_VERSION = 5`.
- `PRAGMA user_version` como fuente de verdad.
- Migración 4: índices `idx_appointments_status`, `idx_waitlist_date`,
  `idx_sessions_expires`.
- Migración 5: tabla `branding` para logo y marca de agua.
- Backup previo con `VACUUM INTO` en `data/backups/` antes de aplicar
  migraciones sobre una base existente.
- Transacción por migración y actualización de `meta.schema_version`.
- Limpieza de sesiones vencidas al abrir la base.

Pruebas `server/db.test.ts`:

- una base nueva queda en versión 5 y tiene la tabla/índices;
- una base existente con `user_version=0` se migra y deja un archivo
  `agenda-pre-migration-*.db`.

No se migró ninguna base real del usuario; solo bases temporales de test.

---

## 7. Sesiones, cabeceras y contenedor

### Sesiones

- `server/auth.ts`: `hashToken` con SHA-256.
- `server/app.ts`: login guarda el hash; `currentUser`, logout y cambio de
  contraseña hashean el token de la cookie.
- Las sesiones viejas en texto plano dejan de ser válidas; los usuarios deben
  volver a iniciar sesión una vez.
- `openDb` limpia sesiones vencidas.

### Cabeceras

En `server/app.ts` se agregan:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: same-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- CSP con `default-src 'self'`, `img-src 'self' data: blob:`,
  `style-src 'self' 'unsafe-inline'`, `script-src 'self'`,
  `frame-ancestors 'none'`, `form-action 'self'`.
- HSTS solo si la request es segura.

### Contenedor

- `install.sh`: si se ejecuta como root, escribe `APP_UID=1000`,
  `APP_GID=1000` y ajusta `./data`.
- Compose sigue usando `user: "${APP_UID}:${APP_GID}"`; ya no corre root por
  instalar con `sudo`.

### Health

- `GET /api/health` ejecuta `SELECT 1`; devuelve 503 si la base no responde.
- El healthcheck de Docker ahora detecta una base caída.

---

## 8. Archivos principales modificados

- `server/app.ts`: códigos, lookup, teléfono, trust proxy, Host, headers,
  sesiones, CRUD, branding, health.
- `server/db.ts`: migraciones, backup, limpieza de sesiones, versión 5.
- `server/auth.ts`: hash de token.
- `server/validation.ts`: nuevo.
- `server/branding.ts`: nuevo.
- `server/index.ts`: variables de proxy/versión/commit.
- `server/app.test.ts`, `server/db.test.ts`, `src/shared/color.test.ts`.
- `src/public/BookingPage.tsx`: lookup con teléfono, marca, watermark.
- `src/ticket-image.ts`: identidad, demo, logo.
- `src/admin/InstitutionalIdentity.tsx`: nuevo.
- `src/admin/AdminApp.tsx`, `src/admin/Login.tsx`, `src/ui.tsx`, `src/App.tsx`.
- `src/types.ts`, `src/shared/types.ts`, `src/shared/color.ts`, `src/branding.ts`.
- `src/styles.css`, `src/api.ts`.
- `install.sh`, `update.sh`, `docker-compose.yml`, `.env.example`, `VERSION`.
- `README.md`, `PROJECT_STATUS.md`, `PROJECT_DECISIONS.md`, `PROJECT_BRIEF.md`.

---

## 9. Pendientes de seguridad

- Rate limit en memoria con máximo de claves y limpieza de vencidas; si se
  escala a varias instancias, mover al proxy o a un store compartido.
- CSRF explícito en mutaciones admin: cookie `agenda_csrf` + header
  `x-csrf-token`, con pruebas negativas y positivas. Logout también exige token
  cuando hay sesión; sin sesión solo limpia cookies.
- No hay RBAC ni rol de profesional.
- La lista de espera no tiene conversión automática ni vínculo con turnos.
- El circuito de estados sigue sin máquina de transiciones.
- No se probó en navegador real ni con Docker real en este host.
