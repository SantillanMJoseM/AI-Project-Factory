# 02 — Auditoría Ponytail

**Qué hace este repo:** demo funcional y base autoalojable para que un consultorio organice turnos de varios profesionales, con reserva pública sin cuenta, panel administrador, lista de espera y un comprobante descargable en PNG.

**Carga asumida:** un consultorio pequeño, un solo contenedor, uno o pocos administradores y decenas de turnos por día. No está diseñado para múltiples instancias, internet abierto sin proxy ni datos de salud reales.

**Método:** lectura del código real, ejecución de 63 tests en SQLite `:memory:`, typecheck, build y `npm audit`. No se modificó código, esquema ni base de datos.

**Resumen:** 1 crítico, 5 altos, 11 medios y 3 bajos. Los números permiten pedir “corregí el 1 y el 2”.

---

## CRÍTICO

### 1. Cualquiera puede enumerar turnos y leer nombre y teléfono

- **Archivo / ubicación:** `server/app.ts:107-115` (generación del código) y `server/app.ts:431-438` (consulta pública). Seed secuencial en `server/verticals/consultorios.ts:284`.
- **Evidencia:** el código tiene 4 caracteres de un alfabeto de 32: `32^4 = 1.048.576` combinaciones. `GET /api/public/appointments/:code` no pasa por ningún limitador y devuelve el turno completo, incluidos `patientName` y `patientPhone`. En demo los códigos son `TUR-0001`, `TUR-0002`, etc.
- **Caso concreto:** un atacante recorre códigos con un script. En demo lee todos los turnos ficticios; en modo real lee nombre y teléfono de pacientes y puede cancelar turnos con el mismo código. A 100 pedidos por segundo, el espacio completo se recorre en menos de 3 horas.
- **Recomendación:** subir el código a 8–10 caracteres (40–50 bits), limitar también la lectura por IP y por código, y no devolver el teléfono sin un segundo dato (por ejemplo, últimos 4 dígitos del teléfono). El código sigue siendo la credencial, pero deja de ser adivinable.
- **Si no se corrige:** fuga de datos personales y cancelaciones no autorizadas. Es el hallazgo más grave para una instalación real.

---

## ALTO

### 2. `trust proxy` abierto permite saltar la allowlist y los rate limits

- **Archivo / ubicación:** `server/app.ts:242` (`app.set('trust proxy', true)`), `server/app.ts:247` (Host), `server/app.ts:304` (IP para escrituras) y `server/app.ts:489` (IP para login).
- **Evidencia:** con `trust proxy` en `true`, Express toma `req.hostname` de `X-Forwarded-Host` y `req.ip` de `X-Forwarded-For`. La allowlist de Host y los dos limitadores usan esos valores.
- **Caso concreto:** un pedido directo al puerto 8080 con `X-Forwarded-Host: agenda.jscompany.com.ar` pasa la allowlist aunque el Host real sea otro. Con `X-Forwarded-For` cambiado en cada intento, el límite de 5 fallos de login y el de 30 escrituras se reinician artificialmente.
- **Recomendación:** confiar solo en el proxy exacto (`trust proxy` con IP/hop concreto), validar el header `Host` real en lugar de `req.hostname`, y usar `req.socket.remoteAddress` para los límites, o aceptar el header del proxy solo si la conexión viene de ese proxy. El túnel/proxy debe sobrescribir los headers, no agregarlos.
- **Si no se corrige:** la allowlist de Host y los rate limits existen en el papel, pero no protegen.

### 3. No hay migraciones: un cambio de esquema rompe instalaciones existentes

- **Archivo / ubicación:** `server/db.ts:32-148` (esquema) y `server/db.ts:282` (`schema_version`).
- **Evidencia:** `openDb` solo ejecuta `CREATE TABLE IF NOT EXISTS`. `schema_version = '3'` se escribe en el seed, pero ningún código lo lee ni aplica cambios. No hay carpeta de migraciones, `PRAGMA user_version` ni runner.
- **Caso concreto:** el próximo release agrega una columna o un índice. Una base existente no la recibe; la consulta falla o el arranque queda a medias. Hoy no hay migraciones pendientes porque no existe el mecanismo.
- **Recomendación:** runner mínimo con `PRAGMA user_version`, migraciones SQL ordenadas y una transacción por paso. Antes de migrar, backup automático.
- **Si no se corrige:** cada actualización con cambio de esquema se convierte en una intervención manual y un riesgo de pérdida de datos.

### 4. El CRUD admin acepta datos inválidos y puede devolver 500

- **Archivo / ubicación:** `server/app.ts:849-886` (POST/PATCH de configuración), `server/app.ts:930-933` (error handler) y `src/shared/logic.ts:62-76` (slots).
- **Evidencia:** las rutas CRUD solo verifican campos requeridos. No validan tipos, horas `HH:mm`, `start < end`, fechas ordenadas ni duplicados. Los CHECK/FK de SQLite lanzan excepción y el handler responde 500 “Error interno”. `generateSlots` no deduplica slots de bloques superpuestos.
- **Caso concreto:** `POST /api/admin/schedules` con `{ start: "9:00", end: "8:00" }` se acepta y deja un horario inválido. `durationMin: 0` produce un 500. Dos bloques superpuestos hacen que la misma hora aparezca dos veces en la disponibilidad.
- **Recomendación:** validar cada campo en la API (formato, rango, relación y orden), convertir errores `SQLITE_CONSTRAINT` en 400/409 y deduplicar los slots. Agregar tests de estos casos.
- **Si no se corrige:** configuración corrupta, errores 500 y disponibilidad incorrecta.

### 5. `update.sh` puede borrar cambios ajenos si se ejecuta dentro del monorepo

- **Archivo / ubicación:** `update.sh:12-20`.
- **Evidencia:** `DIR` es `projects/agenda`, pero `git fetch` y `git checkout -f -B main origin/main` operan sobre el repositorio Git completo. En este monorepo hay 99 cambios pendientes fuera de la app.
- **Caso concreto:** un desarrollador ejecuta `./update.sh` desde `projects/agenda` para actualizar la demo; Git descarta con `-f` todos los cambios versionados del monorepo, no solo los de la app.
- **Recomendación:** comprobar que `git rev-parse --show-toplevel` sea igual a `DIR`; si no, abortar con un mensaje que indique usar el clon independiente. Documentarlo en README.
- **Si no se corrige:** pérdida de trabajo no relacionado con la agenda.

### 6. El contenedor corre como root si se instala como root

- **Archivo / ubicación:** `install.sh:491-492` (`APP_UID=$(id -u)`), `docker-compose.yml:10` (`user: "${APP_UID}:${APP_GID}"`) y `Dockerfile:31` (`USER node`).
- **Evidencia:** Compose sobreescribe el usuario de la imagen. Si el instalador se ejecuta con `sudo`, escribe `0:0` y el proceso corre como root dentro del contenedor, con el volumen `./data` escribible.
- **Caso concreto:** el README indica ejecutar como root o con sudo; en ese caso `docker compose exec agenda id` devuelve `uid=0(root)`.
- **Recomendación:** si se ejecuta como root, usar un UID/GID no privilegiado (por ejemplo 1000) y hacer `chown` del volumen; o rechazar la instalación como root y pedir un usuario del grupo `docker`.
- **Si no se corrige:** un fallo en la app o en una dependencia tiene privilegios de root dentro del contenedor y acceso de escritura al volumen.

---

## MEDIO

### 7. Carrera de respuestas en el formulario de reserva

- **Archivo / ubicación:** `src/public/BookingPage.tsx:56-82`.
- **Evidencia:** los `useEffect` de servicios y disponibilidad no cancelan ni ignoran respuestas anteriores. Cada respuesta llama a `setServices`, `setAvailability` y `setLoadingSlots` sin verificar si sigue siendo la selección actual.
- **Caso concreto:** el paciente elige al profesional A y enseguida al B. Si la respuesta de A llega después, la lista de prácticas y los horarios que ve corresponden a A aunque el selector diga B. Al confirmar, el servidor puede rechazar el turno o el paciente reserva un horario distinto del que creyó elegir.
- **Recomendación:** usar `AbortController` o una bandera `active` en el cleanup de cada efecto, y aplicar la respuesta solo si el efecto sigue vigente. Test de dos selecciones rápidas.
- **Si no se corrige:** confusión y reservas fallidas en redes lentas.

### 8. El modal no atrapa ni devuelve el foco

- **Archivo / ubicación:** `src/ui.tsx:54-85`.
- **Evidencia:** el modal maneja Escape y, en modo full, bloquea el scroll. No mueve el foco al diálogo, no encierra Tab dentro y no restaura el foco al cerrar. El contenido de fondo no queda `inert`.
- **Caso concreto:** con teclado, Tab desde el botón “Descargar imagen” pasa a la página detrás del modal. Al cerrar, el foco se pierde y el usuario de lector de pantalla no sabe dónde está.
- **Recomendación:** enfocar el diálogo o el botón de cerrar al abrir, atrapar Tab/Shift+Tab, restaurar el elemento previo y marcar el fondo como inerte. O migrar a `<dialog>` nativo.
- **Si no se corrige:** el ticket y los formularios admin son difíciles de usar sin mouse.

### 9. Las tablas admin se recortan en móvil

- **Archivo / ubicación:** `src/styles.css:867-870` (`.table-card { overflow: hidden }`), `src/admin/Appointments.tsx:75`, `src/admin/WaitlistAudit.tsx:45` y `:105`.
- **Evidencia:** las tablas de turnos, lista de espera y auditoría están dentro de `.card.table-card` sin un contenedor `.table-scroll`. La tabla de turnos tiene 7 columnas.
- **Caso concreto:** en un teléfono de 390 px, es probable que las columnas de estado/código queden fuera de la tarjeta y no haya scroll horizontal; el administrador no puede ver ni tocar esas acciones.
- **Recomendación:** `overflow-x: auto` en `.table-card` o envolver esas tablas en `.table-scroll`, como ya hace Configuración.
- **Si no se corrige:** el panel puede quedar inoperable desde el teléfono.

### 10. El ticket PNG hardcodea demo/vertical y puede desbordar textos largos

- **Archivo / ubicación:** `src/ticket-image.ts:122` (“AGENDA CONSULTORIOS”), `src/ticket-image.ts:244` (“Datos ficticios”), `src/ticket-image.ts:55-69` (`fittedSize`) y `src/public/BookingPage.tsx:449` (título hardcodeado).
- **Evidencia:** la imagen siempre dice “Proyecto demostrativo · JSCompany · Datos ficticios” y “Agenda Consultorios”, aunque la instalación sea real o el vertical sea otro. `fittedSize` reduce hasta 30 px, pero no parte ni recorta el texto; un nombre de 100 caracteres puede salir del ancho de 824 px.
- **Caso concreto:** una clínica instala en modo real, descarga el ticket y entrega un comprobante que dice “Datos ficticios”. Si se agrega `agenda-estetica`, el ticket sigue diciendo “Agenda Consultorios”. Un nombre largo se sale de la tarjeta.
- **Recomendación:** pasar `config.vertical` y `demoMode` a la generación; mostrar el aviso solo en demo; envolver o truncar con elipsis y limitar longitudes en la API.
- **Si no se corrige:** branding incorrecto, texto legal engañoso y comprobantes ilegibles.

### 11. El circuito de estados no tiene transiciones permitidas

- **Archivo / ubicación:** `src/admin/AppointmentDetail.tsx:70-76` y `server/app.ts:704-712`.
- **Evidencia:** el select del admin ofrece los seis estados siempre. El servidor solo valida que el estado sea coherente con la fecha; no valida desde qué estado se viene.
- **Caso concreto:** un turno cancelado a futuro se puede volver a “Confirmado”; un turno atendido hoy se puede volver a “En sala”; se puede saltar de “Pendiente” a “Atendido” sin pasar por confirmación o sala.
- **Recomendación:** definir un mapa de transiciones (`pendiente → confirmada → en_sala → atendida`, más `ausente`/`cancelada`), validarlo en el servidor y ofrecer solo las acciones válidas en la UI, con confirmación para cancelar.
- **Si no se corrige:** historial inconsistente y cambios accidentales.

### 12. El healthcheck no comprueba la base

- **Archivo / ubicación:** `server/app.ts:918-920`.
- **Evidencia:** `/api/health` devuelve `{ ok: true }` sin ejecutar ninguna consulta. El `HEALTHCHECK` de Docker depende de esa respuesta.
- **Caso concreto:** la base está bloqueada, corrupta o el volumen no está montado; el endpoint sigue en 200 y Docker marca el contenedor como saludable, pero los turnos fallan.
- **Recomendación:** ejecutar `SELECT 1` o una consulta de esquema y devolver 503 si falla. Mantener el endpoint barato.
- **Si no se corrige:** caídas silenciosas y reinicios que no se disparan.

### 13. Sesiones en texto plano y sin limpieza

- **Archivo / ubicación:** `server/app.ts:501-505`, `server/db.ts:43-48` y `server/app.ts:272-287`.
- **Evidencia:** el token de 32 bytes se guarda tal cual en `sessions.token`. No hay índice por `expires_at` ni job de limpieza; las sesiones vencidas se borran solo si alguien usa ese token.
- **Caso concreto:** un backup de `data/agenda.db` filtrado permite reutilizar sesiones válidas hasta 12 horas. Con el tiempo, la tabla acumula filas vencidas.
- **Recomendación:** guardar un hash SHA-256 del token, indexar `expires_at` y limpiar al arrancar o en un job liviano. Rotar el token al cambiar contraseña ya se hace para las otras sesiones.
- **Si no se corrige:** robo de sesión a partir de un backup y crecimiento innecesario.

### 14. Faltan cabeceras de seguridad y CSRF explícito

- **Archivo / ubicación:** `server/app.ts:240-265` y `index.html`.
- **Evidencia:** no hay `helmet`, CSP, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` ni HSTS en la app. El chequeo de `Origin` solo corre si el header existe; no hay token CSRF.
- **Caso concreto:** el sitio se puede embeber en un iframe ajeno (clickjacking). Un POST cross-site sin `Origin` depende solo de `SameSite=Lax`; si se relaja la cookie o se comparte el dominio, el admin queda expuesto.
- **Recomendación:** agregar `helmet` con CSP y `frame-ancestors`, `Referrer-Policy` y HSTS en el proxy; exigir `Origin`/`Referer` válidos o un token CSRF para mutaciones admin.
- **Si no se corrige:** clickjacking y CSRF en el panel.

### 15. El vertical no está realmente desacoplado

- **Archivo / ubicación:** `server/app.ts:20`, `server/db.ts:5`, `server/verticals/consultorios.ts` y README (“cada vertical aporta su configuración”).
- **Evidencia:** el núcleo importa directamente `{ vertical }` y `buildDemoData` de `consultorios`. No hay registro de verticales, variable de entorno ni inyección de configuración. `Config.vertical.terms` existe pero no se usa en la UI.
- **Caso concreto:** para agregar `agenda-estetica` hay que editar `app.ts`, `db.ts` y el seed, no solo agregar un archivo de vertical. La promesa de “sin duplicar el núcleo” no se cumple.
- **Recomendación:** un registro de verticales seleccionable por `VERTICAL`, inyectar configuración y seed en `createApp`/`openDb`, y usar `terms` en la UI.
- **Si no se corrige:** el próximo vertical duplica o ensucia el núcleo.

### 16. El README de privacidad contradice el modo real

- **Archivo / ubicación:** `README.md:365-370` y `PROJECT_BRIEF.md` (“solo datos ficticios”).
- **Evidencia:** el README dice “Sin historial clínico, diagnósticos ni datos reales de pacientes”, pero el modo real guarda nombre y teléfono reales en `appointments` y `waitlist`.
- **Caso concreto:** una clínica lee la sección de seguridad y cree que la app no almacena datos personales; en realidad sí, y también los incluye en backups y en la imagen del ticket.
- **Recomendación:** separar “demo con datos ficticios” de “instalación real con PII”; documentar retención, backups, acceso y eliminación.
- **Si no se corrige:** expectativa de privacidad incorrecta y riesgo de cumplimiento.

### 17. No hay CI, lint ni E2E, y faltan tests de los riesgos principales

- **Archivo / ubicación:** `package.json:6-12`; no existe `.github/workflows`; tests actuales en `server/*.test.ts`, `src/shared/*.test.ts` y `src/ticket-image.test.ts`.
- **Evidencia:** los 63 tests pasan, pero no cubren enumeración de códigos, spoofing de proxy, validación del CRUD, migraciones, carrera del formulario, foco del modal, dibujo del PNG, instalador dentro del repo ni flujo E2E.
- **Caso concreto:** un cambio futuro vuelve a introducir el código de 4 caracteres o rompe el CRUD y el CI no lo detecta.
- **Recomendación:** CI con `npm test`, `tsc --noEmit`, `npm audit` y build; agregar tests dirigidos a los hallazgos 1–6; un E2E de reserva + login + cambio de estado; ESLint/Prettier.
- **Si no se corrige:** regresiones silenciosas y menos confianza para tocar el código.

---

## BAJO

### 18. El limitador en memoria no tiene techo y no se comparte

- **Archivo / ubicación:** `server/auth.ts:23-49`.
- **Evidencia:** `LoginLimiter` guarda un `Map` por IP+usuario. No hay límite de entradas ni limpieza de claves inactivas. Es por proceso.
- **Caso concreto:** un atacante varía usuario e IP (más fácil con el hallazgo 2) y hace crecer el mapa; al reiniciar, los límites se resetean. Con dos instancias, cada una tiene su propio límite.
- **Recomendación:** limitar el tamaño del mapa, limpiar claves viejas y, si se escala, usar un store compartido o el rate limit del proxy.
- **Si no se corrige:** consumo de memoria y límites inconsistentes.

### 19. Las versiones están desalineadas

- **Archivo / ubicación:** `package.json:3` (`0.1.0`), `docker-compose.yml:4` (`agenda-consultorios:0.1.0`), `PROJECT_BRIEF.md` (“v0.1.0”) y README (`v0.1.7`).
- **Evidencia:** el release real es `consultorios-v0.1.7`, pero el paquete y la imagen siguen en `0.1.0`.
- **Caso concreto:** en el servidor no se puede saber qué código corre mirando la imagen o `package.json`; hay que mirar el tag de Git.
- **Recomendación:** una sola fuente de versión, build arg para la imagen y mostrarla en la UI/health.
- **Si no se corrige:** confusión operativa y rollbacks más difíciles.

### 20. Quedan artefactos locales con una cookie de sesión

- **Archivo / ubicación:** `projects/agenda/.tmp/` (ignorado por `.gitignore` y `.dockerignore`).
- **Evidencia:** 284 KB con `import.db`, `manual.db`, `real.db`, logs, PIDs y `cookies.txt` (256 bytes) que contiene una cookie `agenda_session`.
- **Caso concreto:** si se copia la carpeta para depurar o se comparte un backup del host, se puede reutilizar la sesión mientras no expire.
- **Recomendación:** borrar `.tmp/`, rotar esa sesión si todavía es válida y agregar una limpieza al cierre de pruebas.
- **Si no se corrige:** fuga de credencial local y ruido en el árbol de trabajo.

---

## Hallazgos menores no detallados

Quedaron fuera del detalle, para no superar 20:

1. El reset demo borra `audit_log` (`server/db.ts:198-211`).
2. La búsqueda admin no tiene debounce: un request por tecla (`src/admin/Appointments.tsx:22-31`).
3. El dashboard hace N+1 consultas por profesional y por día (`server/app.ts:581,619`).
4. `limit` negativo puede pedir todas las filas (`server/app.ts:659,786`).
5. `LIKE` no escapa `%` ni `_` en la búsqueda (`server/app.ts:651-655`).
6. No hay `engines` ni `.nvmrc`; Node 22 solo está documentado.

---

## Veredicto

**Demo sólida, no lista para producción con datos reales.** El flujo principal funciona y los tests base son útiles, pero antes de abrirla a pacientes hay que corregir el código enumerable, el proxy/rate limit, las migraciones y la validación del CRUD admin.

**Lean:** se pueden quitar unas 30–40 líneas sin perder funciones (por ejemplo, `AppointmentRow` sin uso y las listas de estados duplicadas). No hay dependencias claramente eliminables; las 5 de producción se usan.

**No comprobado:** ejecución real con Docker (daemon no disponible), navegador/E2E (faltan bibliotecas del sistema), base de producción real, túnel/Cloudflare, otros proyectos del monorepo e integraciones externas (no existen en esta app).
