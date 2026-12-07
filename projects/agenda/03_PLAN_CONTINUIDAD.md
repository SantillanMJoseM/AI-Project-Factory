# 03 — Plan de continuidad

**Estado:** diagnóstico terminado. No se implementó nada.
**Regla:** no avanzar con código hasta que se autorice este plan y se confirmen las decisiones de alcance.

El orden prioriza primero lo que evita fuga de datos, pérdida de trabajo y corrupción; después lo que mejora la operación y la experiencia; al final, integraciones nuevas.

---

## 1. Prioridades

| Prioridad | Tema | Hallazgo | Impacto | Esfuerzo |
|---|---|---|---|---:|
| P0 | Código de turno enumerable y lectura sin límite | 1 | Fuga de PII y cancelaciones | M |
| P0 | `trust proxy` abierto | 2 | Allowlist y rate limit inútiles | S |
| P0 | Migraciones ausentes | 3 | Upgrades rompen bases existentes | M |
| P0 | CRUD admin sin validación | 4 | Datos corruptos y 500 | M |
| P0 | `update.sh` dentro del monorepo | 5 | Pérdida de cambios ajenos | S |
| P0 | Contenedor root | 6 | Mayor impacto de un fallo | S |
| P1 | Carrera de respuestas en reserva | 7 | Horarios/prácticas incorrectos | S |
| P1 | Foco del modal | 8 | Inaccesible con teclado/lector | S |
| P1 | Tablas admin en móvil | 9 | Panel no operable en teléfono | S |
| P1 | Ticket con branding/demo hardcodeado | 10 | Comprobante incorrecto | M |
| P1 | Transiciones de estado libres | 11 | Historial inconsistente | M |
| P1 | Healthcheck sin base | 12 | Caídas silenciosas | S |
| P1 | Sesiones en texto plano | 13 | Secuestro desde backup | S |
| P1 | Cabeceras/CSRF | 14 | Clickjacking/CSRF | M |
| P1 | Vertical acoplado | 15 | Próximo vertical duplica núcleo | M |
| P1 | README de privacidad | 16 | Expectativa legal incorrecta | S |
| P1 | CI/lint/E2E y tests faltantes | 17 | Regresiones | M |
| P2 | Limitador sin techo | 18 | Memoria y límites inconsistentes | S |
| P2 | Versiones desalineadas | 19 | Operación confusa | S |
| P2 | Artefactos `.tmp` con cookie | 20 | Fuga local | S |

**Referencias:** los números remiten a `02_AUDITORIA_PONYTAIL.md`.

---

## 2. Fase 0 — Antes de cualquier dato real

### Tarea 1 — Endurecer el código de turno y la consulta pública

**Archivos:** `server/app.ts` (`newCode`, `GET /api/public/appointments/:code`), `src/public/BookingPage.tsx`, tests.

**Qué hacer:**

- Generar códigos de 8–10 caracteres con aleatoriedad criptográfica (mínimo 40 bits).
- Mantener el formato legible `TUR-XXXXXXXX`.
- Aplicar rate limit también a la lectura, por IP y por código.
- No devolver `patientPhone` en la consulta pública sin un segundo factor; pedir últimos 4 dígitos del teléfono o no mostrar el teléfono.
- No reutilizar códigos en el seed demo; generar códigos aleatorios también ahí.
- Agregar tests de enumeración y de rate limit.

**Aceptación:**

- 10.000 intentos de códigos inválidos no revelan ningún turno y terminan limitados.
- Un código válido sigue funcionando desde el teléfono.
- Los tests cubren código inválido, código válido y límite.

**Esfuerzo:** M (1–2 días).

### Tarea 2 — Cerrar `trust proxy`

**Archivos:** `server/app.ts`, `docker-compose.yml`, README.

**Qué hacer:**

- Reemplazar `trust proxy: true` por el proxy exacto (IP o cantidad de hops) o por una variable `TRUST_PROXY`.
- Validar el header `Host` crudo, no `req.hostname`, para la allowlist.
- Usar `req.socket.remoteAddress` para los limitadores, o aceptar `X-Forwarded-For` solo si la conexión viene del proxy confiable.
- Documentar que el túnel/proxy debe sobrescribir `X-Forwarded-*`.

**Aceptación:**

- Un pedido directo con `X-Forwarded-Host` falso recibe 400.
- Cambiar `X-Forwarded-For` no reinicia el límite de login.
- El acceso por LAN y por túnel sigue funcionando.

**Esfuerzo:** S (medio día).

### Tarea 3 — Migraciones versionadas

**Archivos:** `server/db.ts`, nueva carpeta `server/migrations/`, `server/index.ts`, `install.sh` (backup previo).

**Qué hacer:**

- Usar `PRAGMA user_version` o `meta.schema_version` como versión real.
- Crear migraciones SQL ordenadas y una función que aplique solo las pendientes dentro de una transacción.
- Tomar backup antes de migrar en `install.sh` o al arrancar si hay cambios.
- Documentar cómo agregar una migración y cómo restaurar.

**Aceptación:**

- Una base creada con la versión anterior se actualiza sin perder datos.
- Ejecutar dos veces no duplica cambios.
- Si una migración falla, la base queda en la versión anterior y el arranque informa el error.

**Esfuerzo:** M (1–2 días).

### Tarea 4 — Validar el CRUD de configuración

**Archivos:** `server/app.ts`, `src/admin/Settings.tsx`, `src/shared/logic.ts`, tests.

**Qué hacer:**

- Validar por tabla: nombre no vacío y con largo máximo, `HH:mm` válido, `start < end`, `weekday` 0–6, `durationMin` 5–240, fechas ISO y `dateFrom <= dateTo`.
- Verificar que las FKs existan antes de insertar/actualizar.
- Convertir errores `SQLITE_CONSTRAINT` en 400/409 con mensaje claro.
- Deduplicar slots de bloques superpuestos.
- Tests de POST/PATCH inválidos.

**Aceptación:**

- Un horario inválido devuelve 400, no 500.
- Dos bloques superpuestos no duplican horarios.
- La UI muestra el error y no deja datos a medias.

**Esfuerzo:** M (1–2 días).

### Tarea 5 — Proteger `update.sh` en el monorepo

**Archivos:** `update.sh`, README.

**Qué hacer:**

- Comparar `git rev-parse --show-toplevel` con `DIR`.
- Si no coinciden, abortar y explicar que se use el clon independiente.
- Alternativa: mover la lógica a un script que solo funcione en el repo standalone.
- Documentar el riesgo de `git checkout -f`.

**Aceptación:**

- Ejecutar `update.sh` dentro del monorepo no toca archivos fuera de `projects/agenda`.
- En el clon standalone sigue actualizando `main`.

**Esfuerzo:** S (1–2 horas).

### Tarea 6 — Contenedor sin root

**Archivos:** `install.sh`, `docker-compose.yml`, `Dockerfile`, README.

**Qué hacer:**

- Si el instalador corre como root, usar UID/GID no privilegiado (1000 o dedicado) y `chown` de `./data`.
- O rechazar root y pedir un usuario del grupo `docker`.
- Verificar que el healthcheck y el backup sigan funcionando con ese usuario.

**Aceptación:**

- `docker compose exec agenda id` no devuelve `uid=0`.
- La app escribe en `./data` y el backup funciona.
- La instalación como usuario normal sigue igual.

**Esfuerzo:** S (medio día).

---

## 3. Fase 1 — Calidad y operación

### Tarea 7 — Cancelar respuestas viejas en la reserva

**Archivos:** `src/public/BookingPage.tsx`.

**Qué hacer:** `AbortController` o bandera `active` en los efectos de servicios y disponibilidad; no aplicar respuestas de una selección anterior.

**Aceptación:** cambiar de profesional/fecha rápido nunca muestra prácticas u horarios de la selección anterior. Test manual con red lenta y, si se puede, test de componente.

**Esfuerzo:** S.

### Tarea 8 — Foco del modal

**Archivos:** `src/ui.tsx`.

**Qué hacer:** foco inicial, trampa de Tab, restauración al cerrar, fondo inerte o `<dialog>` nativo. Cubre ticket y modales admin.

**Aceptación:** solo con teclado se puede abrir, recorrer, cerrar y volver al botón que abrió. Probarlo con lector de pantalla.

**Esfuerzo:** S–M.

### Tarea 9 — Tablas admin en móvil

**Archivos:** `src/styles.css`, `src/admin/Appointments.tsx`, `src/admin/WaitlistAudit.tsx`.

**Qué hacer:** `overflow-x: auto` en `.table-card` o envolver las tablas en `.table-scroll`. Revisar que el encabezado y las acciones sigan visibles.

**Aceptación:** en 360–390 px se puede desplazar la tabla y llegar a estado/acciones sin recortes.

**Esfuerzo:** S.

### Tarea 10 — Ticket coherente con el vertical y el modo

**Archivos:** `src/ticket-image.ts`, `src/public/BookingPage.tsx`, `src/types.ts`.

**Qué hacer:** pasar `config.vertical.name`, `demoMode` y el nombre del consultorio a la generación. Mostrar “Datos ficticios” solo en demo. Envolver o truncar textos largos y limitar longitudes en la API.

**Aceptación:** en real no aparece “Datos ficticios”; en `agenda-estetica` aparece el nombre correcto; un nombre de 100 caracteres no se sale de la tarjeta.

**Esfuerzo:** M.

### Tarea 11 — Máquina de estados del turno

**Archivos:** `server/app.ts`, `src/admin/AppointmentDetail.tsx`, `src/types.ts`.

**Qué hacer:** definir transiciones permitidas y validarlas en el servidor; en la UI mostrar solo las acciones válidas (Confirmar, En sala, Atendido, Ausente, Cancelar) con confirmación. Mantener `cancelada` como estado final salvo una acción explícita de “reactivar” con motivo.

**Aceptación:** no se puede saltar de pendiente a atendido ni reactivar un cancelado sin acción explícita. El historial de auditoría registra la transición.

**Esfuerzo:** M.

### Tarea 12 — Healthcheck real

**Archivos:** `server/app.ts`, `Dockerfile`.

**Qué hacer:** ejecutar `SELECT 1` o una consulta de esquema; devolver 503 si falla. Mantener el endpoint barato y sin datos sensibles.

**Aceptación:** con la base bloqueada/corrupta, `/api/health` devuelve 503 y Docker marca unhealthy.

**Esfuerzo:** S.

### Tarea 13 — Sesiones más seguras

**Archivos:** `server/app.ts`, `server/db.ts`.

**Qué hacer:** guardar hash SHA-256 del token, indexar `expires_at`, limpiar vencidas al arrancar o en un job liviano. Documentar el tiempo de vida.

**Aceptación:** un backup no permite reutilizar el token en claro; la tabla no crece indefinidamente.

**Esfuerzo:** S.

### Tarea 14 — Cabeceras y CSRF

**Archivos:** `server/app.ts`, `index.html`, proxy/túnel.

**Qué hacer:** `helmet` con CSP y `frame-ancestors`, `Referrer-Policy`, HSTS en el proxy; exigir `Origin`/`Referer` válidos o token CSRF para mutaciones admin.

**Aceptación:** el sitio no se puede embeber en un iframe ajeno; un POST cross-site sin token/Origin válido se rechaza; la app sigue funcionando.

**Esfuerzo:** M.

### Tarea 15 — Vertical desacoplado

**Archivos:** `server/app.ts`, `server/db.ts`, `server/verticals/`, `src/types.ts`.

**Qué hacer:** registro de verticales y selección por variable de entorno; inyectar configuración y seed; usar `terms` en la UI. Mantener `consultorios` como default.

**Aceptación:** agregar `agenda-estetica` no requiere editar el núcleo; los tests de consultorios siguen pasando.

**Esfuerzo:** M–L.

### Tarea 16 — Documentación de privacidad

**Archivos:** `README.md`, `PROJECT_BRIEF.md`.

**Qué hacer:** separar demo (ficticio) de real (PII); documentar qué se guarda, por qué, cuánto tiempo, quién accede, backups y eliminación. Aclarar que la imagen del ticket contiene nombre y datos del turno.

**Aceptación:** un operador puede responder qué datos personales guarda la app y dónde.

**Esfuerzo:** S.

### Tarea 17 — CI, lint y E2E

**Archivos:** `.github/workflows/`, `package.json`, tests.

**Qué hacer:** pipeline con `npm ci`, `npm test`, `tsc --noEmit`, `npm audit`, build. Agregar ESLint/Prettier. Tests dirigidos a los hallazgos 1–6 y un E2E de reserva + login + cambio de estado.

**Aceptación:** un PR no se mergea si falla test, typecheck, audit o build. El E2E corre en CI.

**Esfuerzo:** M.

---

## 4. Fase 2 — Menores

- Tarea 18: limitar el tamaño/limpieza del `LoginLimiter` y evaluar rate limit en el proxy.
- Tarea 19: unificar versión (`package.json`, imagen, README, health/UI).
- Tarea 20: borrar `.tmp/`, rotar la cookie y agregar limpieza de artefactos.
- Reset demo: no borrar `audit_log` o archivarlo antes.
- Búsqueda admin: debounce de 250–300 ms.
- Dashboard: agrupar consultas para evitar N+1.
- `limit` negativo: normalizar a un rango 1–500.
- Búsqueda: escapar `%` y `_` en `LIKE`.
- `engines`/`.nvmrc` con Node 22.
- Revisar `AppointmentRow`, `Config.vertical.terms` y las listas de estados duplicadas.

---

## 5. Fase 3 — Integraciones (solo con alcance aprobado)

No hay código de Mercado Pago, Chatwoot, WAHA/WhatsApp, email/SMS ni webhooks. El `PROJECT_BRIEF` las declara fuera de alcance. Si se quieren, primero hay que decidir:

1. ¿Pagos online o solo seña? ¿Qué proveedor y qué país?
2. ¿WhatsApp para confirmar/recordar o solo para contactar lista de espera?
3. ¿Chatwoot reemplaza la bandeja de la lista de espera o se integra con ella?
4. ¿Quién es el responsable de datos y consentimiento?
5. ¿Se permite enviar mensajes automáticos o solo manuales?

Prerrequisitos técnicos antes de integrar:

- Cola/retry idempotente para mensajes y webhooks.
- Firma/validación de webhooks.
- Credenciales por entorno, nunca en el repo.
- Registro de auditoría de envíos y estados.
- Modo sandbox de cada proveedor.
- Política de reintentos y límites.
- Tests de integración con mocks.

**No iniciar estas tareas hasta tener proveedor, credenciales de prueba y autorización.**

---

## 6. Orden recomendado y esfuerzo

| Semana | Foco | Tareas |
|---|---|---|
| 1 | Seguridad y continuidad | 1, 2, 3, 5, 6 |
| 2 | Validación y calidad | 4, 7, 8, 9, 12 |
| 3 | Operación y UX | 10, 11, 13, 14, 16 |
| 4 | Arquitectura y red de seguridad | 15, 17, 18, 19, 20 |

Es una estimación para una persona con dedicación completa y sin interrupciones. Las tareas 3 y 15 son las que más pueden crecer si se descubre deuda adicional.

---

## 7. Próximas cinco tareas concretas

1. **Subir el código a 8–10 caracteres y limitar la lectura pública** (hallazgo 1).
2. **Cerrar `trust proxy` y validar Host/IP reales** (hallazgo 2).
3. **Implementar migraciones y probar una actualización sobre una base vieja** (hallazgo 3).
4. **Validar el CRUD admin y convertir constraints en 400/409** (hallazgo 4).
5. **Bloquear `update.sh` fuera del repo standalone** (hallazgo 5).

Después de esas cinco, el sistema deja de tener los riesgos que impiden usarlo con datos reales; recién ahí conviene seguir con UX, estados y CI.

---

## 8. Definición de “listo para producción”

- Código de turno no enumerable y lectura limitada.
- Host/rate limit resistentes a headers falsos.
- Migraciones probadas con backup y rollback.
- CRUD admin validado y sin 500 por datos del usuario.
- Contenedor no root y volumen con permisos correctos.
- Healthcheck que detecta base caída.
- Sesiones hasheadas y con limpieza.
- Cabeceras de seguridad y CSRF.
- Circuito de estados definido y auditado.
- CI con tests, typecheck, audit, build y E2E.
- Documentación de privacidad y backups.
- Si hay integraciones: proveedores, credenciales, consentimiento, webhooks firmados y reintentos.

---

## 9. Decisiones que necesito antes de implementar

1. ¿El objetivo es una demo de portfolio o una instalación real con pacientes?
2. ¿Se acepta cambiar el formato del código de turno (más largo) o hay una razón para mantener 4 caracteres?
3. ¿Se van a integrar Mercado Pago, Chatwoot y WAHA/WhatsApp ahora, o siguen fuera de alcance?
4. ¿Se necesita rol de profesional y multi-sede avanzada?
5. ¿Quién administra backups, TLS y túnel en el servidor?

Sin esas respuestas, el plan técnico puede ejecutarse igual para los P0, pero las integraciones y los roles no.
