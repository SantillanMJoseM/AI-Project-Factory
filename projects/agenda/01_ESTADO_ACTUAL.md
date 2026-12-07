# 01 — Estado actual del sistema de turnos

**Proyecto auditado:** `projects/agenda` (Agenda Consultorios).
**Fecha:** 2026-12-07.
**Alcance:** aplicación de turnos, API, base SQLite, scripts de instalación y despliegue. No se auditaron los demás proyectos del monorepo.
**Método:** lectura completa del código de la aplicación, ejecución de tests en memoria, typecheck, build y `npm audit`. No se modificó código, esquema ni base de datos.

---

## 1. Estado general

### 1.1 Tecnologías y versiones

| Pieza | Versión / elección | Evidencia |
|---|---|---|
| Runtime local | Node.js 22.14.0, npm 10.9.2 | `node -v`, `npm -v` |
| Runtime de imagen | `node:22-bookworm-slim` | `Dockerfile:1,19` |
| Frontend | React 18.3.1, React DOM 18.3.1, Vite 6.0.7 | `package.json`, `package-lock.json` |
| Lenguaje | TypeScript 5.7.3, `strict: true` | `package.json`, `tsconfig.json` |
| Backend | Express 4.21.2 | `package.json` |
| Base de datos | SQLite con `better-sqlite3` 11.10.0, WAL, foreign keys ON | `server/db.ts:1,141-147` |
| Ejecución TypeScript | `tsx` 4.19.2 | `package.json`, `Dockerfile:38` |
| Tests | Vitest 2.1.8 | `package.json` |
| UI | Sistema propio de CSS y componentes; sin shadcn/MUI/Radix/Tailwind | `src/styles.css`, `src/ui.tsx` |
| Contenedores | Docker CLI 26.1.5, Compose 2.26.1; daemon no disponible en este host | `docker --version`, `docker info` |
| Host objetivo | Debian 13 (Trixie), x86_64 | `/etc/os-release` |
| Vulnerabilidades de dependencias | 0 en producción, 0 en desarrollo según `npm audit` | `npm audit --omit=dev --json` |

No hay ORM, no hay framework de UI, no hay gestor de estado, no hay servicio de colas ni scheduler.

### 1.2 Arquitectura implementada

Aplicación monolítica en un solo contenedor:

```
Navegador
  ├── React SPA (src/public, src/admin)
  └── fetch /api/*
          │
          ▼
Express (server/app.ts)
  ├── middlewares: Host allowlist, Origin, JSON 64 KB, rate limit en memoria
  ├── rutas públicas: catálogo, disponibilidad, turnos, lista de espera
  ├── rutas de auth: login, logout, me, cambio de contraseña
  ├── rutas admin: dashboard, agenda, turnos, CRUD de configuración, auditoría
  ├── archivos estáticos: dist/
  └── SQLite (server/db.ts) en ./data/agenda.db
```

Decisiones estructurales:

- Un único proceso Node sirve API y frontend compilado.
- SQLite en volumen `./data`, con WAL y foreign keys.
- Sesiones de administrador en la misma base.
- Contraseñas con `scrypt` de `node:crypto`.
- Instalación y actualización con scripts Bash + Docker Compose.
- Un solo rol: administrador. No hay rol de profesional ni cuentas de pacientes.

### 1.3 Estructura de carpetas y módulos

| Ruta | Responsabilidad |
|---|---|
| `src/shared/logic.ts` | Fechas, slots, solapamientos, coherencia estado/fecha |
| `src/shared/types.ts` | Estados, estados que bloquean horario, tipos compartidos |
| `src/types.ts` | Tipos y etiquetas del frontend |
| `src/public/BookingPage.tsx` | Reserva pública, consulta por código, cancelación, ticket e imagen PNG |
| `src/admin/` | Login, panel, agenda, turnos, configuración, lista de espera y auditoría |
| `src/api.ts` | Cliente HTTP y `ApiError` |
| `src/ui.tsx` | Componentes compartidos: modal, campos, badges, fechas |
| `src/ticket-image.ts` | Generación del comprobante PNG con Canvas |
| `src/styles.css` | Sistema visual completo |
| `server/app.ts` | API Express, validaciones, auth, CRUD y estáticos |
| `server/db.ts` | Esquema, apertura de base, admin inicial y seed demo |
| `server/auth.ts` | Hash scrypt, política de contraseña y limitador en memoria |
| `server/verticals/consultorios.ts` | Configuración, catálogo y datos ficticios |
| `server/index.ts` | Arranque, variables de entorno y cierre |
| `server/backup.ts` | Copia consistente con la API de backup de SQLite |
| `server/reset-admin.ts` | Contraseña temporal y cierre de sesiones |
| `install.sh` | Instalación, backup, reset, uninstall, dependencias y `.env` |
| `update.sh` | Fetch de `main`, checkout y reinstalación |
| `Dockerfile` / `docker-compose.yml` | Imagen, healthcheck, volumen, puerto y usuario |
| `README.md` | Operación, Debian 13, API, límites y seguridad |

### 1.4 Estado de Git

| Dato | Valor |
|---|---|
| Rama actual | `main` |
| HEAD | `ca8ddf5 feat(agenda): descarga del turno como imagen PNG y vista simplificada` |
| Tracking | `main...origin/main` |
| Cambios pendientes en `projects/agenda` | 0 (árbol limpio) |
| Tags de release | `consultorios-v0.1.0` a `consultorios-v0.1.7` |
| Repositorio independiente | `agenda-release` en `e20d858`, tag `consultorios-v0.1.7` |
| Cambios pendientes en el monorepo | 99 archivos fuera de `projects/agenda` (agentes, orchestration, docs, otros proyectos). No pertenecen a esta app y no se tocaron. |
| Artefactos locales ignorados | `.tmp/` (284 KB): bases de prueba, logs, PIDs y `cookies.txt` con una cookie `agenda_session` |

**Observación:** la versión de `package.json` es `0.1.0` y la imagen de Compose se etiqueta `agenda-consultorios:0.1.0`, mientras el release real es `v0.1.7`. Es deuda operativa, no un fallo funcional.

---

## 2. Funcionalidades

### 2.1 Terminadas y verificables

- Reserva pública por especialidad → profesional → práctica → fecha → horario.
- Validación de fecha/hora, agenda del profesional, excepciones, consultorio y solapamientos.
- Código de turno `TUR-XXXX` para consultar y cancelar sin cuenta.
- Consulta de turno, cancelación y liberación del horario.
- Lista de espera cuando no hay disponibilidad.
- Login de administrador con sesión en SQLite y cookie httpOnly.
- Cambio obligatorio de contraseña en instalaciones reales.
- Recuperación de acceso con `./install.sh reset-admin`.
- Dashboard con métricas, ocupación, especialidades, próximos turnos y 7 días.
- Agenda diaria por profesional.
- Listado y edición de turnos: estado, fecha, hora, consultorio y nota.
- CRUD de sedes, consultorios, especialidades, profesionales, prácticas, horarios y excepciones.
- Auditoría de acciones administrativas y cancelaciones públicas.
- Reset diario en modo demo.
- Ticket a pantalla completa y descarga PNG 1080×1350.
- Instalador Debian 13 con detección de Docker/Compose, puerto libre, `.env`, backup, reset, uninstall y `--purge`.
- Actualización por `main` y actualización por reclonado documentada.
- Backup SQLite y restauración documentada.
- Healthcheck de Docker.

### 2.2 Parcialmente implementadas

| Funcionalidad | Estado real | Qué falta |
|---|---|---|
| Circuito del turno | Funciona, pero es manual y sin máquina de estados | Confirmación manual por el admin; no hay transiciones permitidas ni botones guiados |
| Lista de espera | Se registra y se lista | No se convierte en turno; el admin debe crear el turno y borrar la solicitud a mano |
| Verticales | Hay un vertical (`consultorios`) | El núcleo importa `consultorios` directamente; no hay registro ni selección de vertical |
| Validación de configuración | Hay CHECK/FK en la base | La API admin no valida tipos, horas ni rangos; errores de constraint terminan en 500 |
| Experiencia móvil | Hay media queries y ticket full-screen | Las tablas admin de 7 columnas pueden quedar recortadas en pantallas chicas |
| Branding del ticket | Funciona para la demo | La imagen y el ticket hardcodean “Agenda Consultorios” y “Datos ficticios” también en modo real |
| Accesibilidad del modal | Tiene `role="dialog"`, `aria-modal`, Escape y bloqueo de scroll | No atrapa el foco ni lo devuelve al cerrar |

### 2.3 Pendientes / no iniciadas

- Mercado Pago y cobros.
- Chatwoot.
- WAHA / WhatsApp.
- Email, SMS o recordatorios.
- Webhooks y procesos en segundo plano.
- Cuentas de pacientes.
- Rol de profesional y permisos por rol.
- Multi-sede avanzada y multi-tenant real.
- Migraciones versionadas.
- CI/CD, lint, E2E y pruebas de carga.
- Observabilidad: logs estructurados, métricas, trazas.
- Backups automáticos programados.
- Publicación efectiva en `agenda.jscompany.com.ar` (el túnel/proxy es externo).

### 2.4 Existe pero no está correctamente integrado

- `Config.vertical.terms` existe en el tipo y en el vertical, pero no se usa en la interfaz.
- `AppointmentRow` en `server/db.ts` está exportado y no se usa en ningún archivo.
- Los estados están definidos dos veces: `src/types.ts` y `src/shared/types.ts`, y una tercera lista local en `server/app.ts`.
- La descarga PNG muestra “Datos ficticios” en cualquier instalación, incluida una real.
- El healthcheck responde `ok` sin consultar la base.
- `update.sh` asume que el repositorio es la app; dentro del monorepo puede descartar cambios ajenos.

---

## 3. Base de datos

### 3.1 Modelo actual

SQLite, archivo `data/agenda.db`, WAL, foreign keys activas.

| Tabla | Campos principales | Relaciones |
|---|---|---|
| `meta` | `key`, `value` | Sin relaciones |
| `users` | `id`, `username`, `password_hash`, `must_change`, `created_at` | 1:N `sessions` |
| `sessions` | `token`, `user_id`, `created_at`, `expires_at` | N:1 `users`, ON DELETE CASCADE |
| `locations` | `id`, `name`, `address`, `phone` | 1:N `rooms`, `professionals`, `appointments` |
| `rooms` | `id`, `location_id`, `name` | N:1 `locations`, ON DELETE CASCADE; 1:N `appointments` |
| `categories` | `id`, `name`, `color` | 1:N `professionals` |
| `professionals` | `id`, `name`, `category_id`, `location_id` | N:1 `categories`, `locations`; 1:N `services`, `schedules`, `schedule_exceptions`, `appointments`, `waitlist` |
| `services` | `id`, `professional_id`, `name`, `duration_min` | N:1 `professionals`, ON DELETE CASCADE; 1:N `appointments` |
| `schedules` | `id`, `professional_id`, `weekday`, `start_time`, `end_time` | N:1 `professionals`, ON DELETE CASCADE |
| `schedule_exceptions` | `id`, `professional_id`, `date_from`, `date_to`, `type`, `reason` | N:1 `professionals`, ON DELETE CASCADE; `professional_id` NULL = global |
| `appointments` | `id`, `code`, `patient_name`, `patient_phone`, `professional_id`, `service_id`, `location_id`, `room_id`, `date`, `start_time`, `duration_min`, `status`, `notes`, `checked_in_at`, `attended_at`, `created_at` | FKs a profesionales, servicios, sedes y consultorios |
| `waitlist` | `id`, `patient_name`, `patient_phone`, `professional_id`, `desired_date`, `created_at` | N:1 `professionals` |
| `audit_log` | `id`, `actor_user_id`, `action`, `entity`, `entity_id`, `detail`, `created_at` | Sin FK; actor es un id suelto |

### 3.2 Índices

- `appointments.code` UNIQUE (índice implícito).
- `idx_appointments_date` sobre `date`.
- `idx_appointments_professional` sobre `(professional_id, date)`.
- Claves primarias de todas las tablas.

Faltan índices para:
- `appointments.status` (dashboard y filtros).
- `waitlist.desired_date` y `waitlist.professional_id`.
- `sessions.expires_at` (limpieza).
- `audit_log.created_at` (listado por orden descendente; hoy usa la PK).

Con el volumen de una demo no es un problema; con miles de turnos empieza a notarse.

### 3.3 Restricciones e integridad

Bien:

- `foreign_keys = ON` en `openDb` (`server/db.ts:145`).
- `services.duration_min` CHECK 5–240.
- `schedules.weekday` CHECK 0–6.
- `schedule_exceptions.type` CHECK `feriado|licencia`.
- `appointments.status` CHECK contra los seis estados.
- `seedDemo` corre dentro de una transacción (`server/db.ts:197`).

Faltan:

- CHECK de formato `HH:mm` en horarios y horas de turno.
- CHECK `start_time < end_time`.
- CHECK de formato de fechas ISO.
- CHECK de `duration_min` en `appointments`.
- CHECK de longitud de nombre/teléfono/notas.
- Restricción única que impida dos turnos del mismo profesional a la misma hora.
- FK o validación de `audit_log.actor_user_id`.
- Índice/limpieza de sesiones expiradas.

### 3.4 Migraciones

**No hay sistema de migraciones.**

- `openDb` solo ejecuta `CREATE TABLE IF NOT EXISTS` (`server/db.ts:141-147`).
- `seedDemo` escribe `meta.schema_version = '3'` (`server/db.ts:282`), pero ningún código lee esa versión ni aplica cambios.
- No hay carpeta `migrations/`, runner, `PRAGMA user_version` ni pasos de upgrade.

Consecuencia: si un release agrega una columna, un índice o un cambio de esquema, una base existente no se actualiza. La app puede fallar al consultar la columna nueva. No hay migraciones ejecutadas ni pendientes porque no existe el mecanismo; el esquema actual se crea de cero.

### 3.5 Consistencia del modelo

- El modelo cubre bien el dominio de turnos, profesionales, servicios, sedes, consultorios, horarios y excepciones.
- La duplicación de estados entre frontend, shared y backend puede desincronizarse.
- La ausencia de una restricción única de solapamiento deja la integridad en manos de la validación de la API. Hoy hay un solo proceso y `better-sqlite3` es síncrono, así que la carrera es improbable; con dos instancias o una restauración manual, sí es posible.
- El seed demo usa códigos secuenciales (`TUR-0001`, `TUR-0002`, …), lo que facilita la enumeración en demo.

---

## 4. Seguridad

### 4.1 Autenticación y autorización

- Contraseñas con `scrypt` y salt aleatorio (`server/auth.ts:3-15`).
- Comparación con `timingSafeEqual`.
- Sesiones en SQLite, token de 32 bytes aleatorios (`server/app.ts:501`).
- Cookie `httpOnly`, `SameSite=Lax`, `secure` según `req.secure`, 12 horas (`server/app.ts:509-515`).
- Cambio obligatorio de contraseña en modo real.
- `reset-admin` invalida todas las sesiones del usuario.
- Un solo rol: administrador. No hay RBAC ni rol de profesional.
- Rate limit de login: 5 fallos por IP+usuario en 15 minutos, en memoria.
- Rate limit de escrituras públicas: 30 por IP en 10 minutos, en memoria.

### 4.2 Validaciones

Bien:

- Reserva pública valida profesional, práctica, fecha, hora, agenda, excepciones, consultorio y solapamiento (`server/app.ts:128-208`).
- Cancelación valida estado y fecha (`server/app.ts:440-456`).
- Estados validados contra la lista (`server/app.ts:704-712`).
- Fechas de estado coherentes con la fecha del turno (`src/shared/logic.ts:84-101`).

Débil:

- CRUD admin no valida tipos, horas, rangos ni relaciones; los errores de SQLite terminan en 500 (`server/app.ts:849-886`, `930-933`).
- Lista de espera solo valida que los campos no estén vacíos y que la fecha tenga formato; no valida fecha pasada, longitud ni profesional disponible.
- No hay límite de longitud de nombre/teléfono/notas en la API; el límite real es el JSON de 64 KB.
- No hay validación de `start < end` ni de bloques superpuestos.

### 4.3 Sesiones y datos sensibles

- El token de sesión se guarda en texto plano en `sessions.token`. Un backup o una copia de la base permite reutilizar sesiones válidas hasta 12 horas.
- No hay limpieza de sesiones expiradas; se borran solo al usarlas o al hacer logout.
- La base guarda nombre y teléfono de pacientes, y la lista de espera también. Es PII.
- El código de turno es la única credencial pública. Con 4 caracteres y sin rate limit de lectura, es enumerable.
- La imagen PNG incluye nombre del paciente y datos del turno; no incluye teléfono.
- No hay cifrado en reposo; depende del disco/volumen.
- Los backups quedan dentro del mismo volumen `./data`; si se pierde el volumen, se pierden base y backups.

### 4.4 Cabeceras, CSRF y proxy

- No se usa `helmet`.
- No hay CSP, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` ni HSTS en la app.
- El chequeo de `Origin` solo se aplica si el header existe y el método no es GET/HEAD (`server/app.ts:251-263`).
- No hay token CSRF explícito; se apoya en `SameSite=Lax` y el chequeo de Origin.
- `app.set('trust proxy', true)` (`server/app.ts:242`) confía en `X-Forwarded-Host` y `X-Forwarded-For` de cualquier cliente. Esto permite saltar la allowlist de Host y falsificar la IP usada por los limitadores si la app se accede directamente.

### 4.5 Contenedor y despliegue

- `no-new-privileges: true`.
- El contenedor publica `0.0.0.0:${HOST_PORT}`; el firewall/proxy queda fuera.
- Si `install.sh` se ejecuta como root, escribe `APP_UID=0`/`APP_GID=0` y Compose sobreescribe el `USER node` del Dockerfile: el contenedor corre como root.
- No hay límites de CPU/memoria, rootfs de solo lectura ni `cap_drop`.
- El instalador descarga `get.docker.com` y el binario de Compose sin verificación de checksum.
- HTTPS y TLS quedan a cargo del túnel/proxy; la app no redirige HTTP a HTTPS.

### 4.6 Dependencias

`npm audit --omit=dev` reporta 0 vulnerabilidades conocidas en producción y 0 en desarrollo. No es una garantía de seguridad, solo del estado del árbol de dependencias en la fecha de la auditoría.

---

## 5. Integraciones

| Integración | Estado | Evidencia |
|---|---|---|
| Mercado Pago | **No implementado** | Sin dependencias, rutas, variables ni webhooks en `projects/agenda` |
| Chatwoot | **No implementado** | Sin código ni configuración |
| WAHA / WhatsApp | **No implementado** | Sin código ni configuración |
| Email / SMTP | **No implementado** | Sin dependencias ni envío |
| SMS | **No implementado** | Sin proveedor |
| Webhooks | **No implementado** | Sin endpoints de entrada/salida |
| Procesos en segundo plano | **Solo reset demo perezoso** | `maybeResetDemo` se ejecuta en cada request; no hay scheduler |
| Cloudflare Tunnel | **Documentado, no configurado** | README indica que el túnel es externo |
| Docker / Compose | **Implementado** | `Dockerfile`, `docker-compose.yml`, `install.sh` |
| Backup | **Manual** | `./install.sh backup`; no hay cron |

El `PROJECT_BRIEF.md` declara explícitamente fuera de alcance las integraciones externas, el envío de mensajes y los cobros. Por eso no deben considerarse “rotas”: no existen por decisión de alcance. Si el objetivo cambió, es una fase nueva.

En el monorepo hay un documento ajeno (`TESTDESA_AUDITORIA_RECURSOS.md`) que menciona contenedores `cap-waha` y `cap-chatwoot`; no forma parte de esta aplicación y no se auditó.

---

## 6. Calidad

### 6.1 Tests y verificaciones ejecutadas

| Verificación | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa, sin errores |
| `npx vitest run` | 63 tests, 5 archivos, todos pasan |
| `npm run build` | Pasa; genera `dist/` |
| `npm audit --omit=dev` | 0 vulnerabilidades de producción |
| Tests de API | Usan SQLite `:memory:`; no tocan `data/agenda.db` |
| Docker real | No ejecutado: el daemon no está disponible en este host |

Cobertura funcional de los tests:

- Lógica de slots, solapamientos, fechas, estados y excepciones.
- Seed demo en tres fechas distintas.
- Hash, política de contraseña y limitador.
- Reserva, duplicado, cancelación, disponibilidad y rechazo fuera de agenda.
- Auth admin, cambio obligatorio, bloqueo por intentos, config y host allowlist.
- Nombre y fecha del archivo de imagen.

### 6.2 Huecos de prueba

No hay tests para:

- Enumeración de códigos y rate limit de lectura pública.
- Suplantación de `X-Forwarded-Host` / `X-Forwarded-For`.
- Validación y errores de constraint del CRUD admin.
- Migraciones de esquema.
- Carrera de respuestas en el formulario de reserva.
- Foco del modal y accesibilidad.
- Dibujo real del PNG (solo se prueban nombre y fecha).
- Instalador dentro del repositorio (las pruebas fueron simuladas fuera del repo).
- E2E de navegador, mobile y flujo completo admin.
- Carga y concurrencia.

No hay CI, ESLint, Prettier ni `engines` en `package.json`.

### 6.3 Errores y riesgos conocidos

- Enumeración de turnos por código corto y sin límite de lectura.
- Bypass de allowlist/rate limit con `trust proxy` abierto.
- CRUD admin que puede devolver 500 o dejar horarios inválidos.
- `update.sh` peligroso dentro del monorepo.
- Contenedor root si se instala como root.
- Carrera de respuestas en la reserva.
- Modal sin focus trap.
- Tablas admin recortadas en móvil.
- Ticket con branding/demo hardcodeados y textos largos que pueden desbordar.
- Healthcheck que no verifica la base.
- Sesiones en texto plano y sin limpieza.
- Sin migraciones.
- Sin cabeceras de seguridad/CSRF explícito.

### 6.4 Deuda técnica

- `server/app.ts` concentra rutas, validación, auth, CRUD y estáticos en 936 líneas.
- Tres definiciones de estados (`src/types.ts`, `src/shared/types.ts`, `server/app.ts`).
- `AppointmentRow` sin uso.
- `Config.vertical.terms` sin uso.
- `package.json` y la imagen Docker siguen en `0.1.0`.
- `PROJECT_BRIEF.md` sigue diciendo “v0.1.0”.
- No hay migraciones ni CI.
- El vertical está acoplado al núcleo.
- La documentación de privacidad no distingue demo de instalación real.

---

## 7. Estimación de avance

| Alcance | Avance estimado | Fundamento |
|---|---:|---|
| Demo/MVP declarado en `PROJECT_BRIEF.md` | **85 %** | Flujos principales, panel, instalador, backup y tests existen. Faltan endurecimiento, migraciones, E2E y detalles de UX. |
| Sistema productivo con pagos/mensajería | **35–40 %** | No hay Mercado Pago, Chatwoot, WAHA/WhatsApp, email/SMS, roles, multi-tenant, migraciones, observabilidad ni CI. |

El porcentaje alto de la demo no significa “listo para producción”: significa que el alcance demo está casi completo. Las brechas de seguridad y continuidad son las que impiden considerarlo productivo.

---

## 8. Conclusión

El sistema es una demo funcional y coherente, con buenos cimientos: modelo de datos claro, validación de reservas, tests útiles, instalador completo y una UX pública cuidada. No está listo para operar con datos reales sin resolver primero la enumeración de códigos, el proxy/rate limit, las migraciones y la validación del CRUD admin.

La auditoría detallada y el plan de continuidad están en:

- `02_AUDITORIA_PONYTAIL.md`
- `03_PLAN_CONTINUIDAD.md`
