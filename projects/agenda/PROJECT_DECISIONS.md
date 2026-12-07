# Decisiones — Agenda Consultorios

- **Stack**: React + Vite + TypeScript; Express + better-sqlite3; un solo
  contenedor con volumen `./data`. Menos piezas que un front y back separados y
  persistencia real sin servicio de base externo.
- **Verticales**: núcleo compartido (`src/shared`, `server/app.ts`, `server/db.ts`)
  y configuración/seed por vertical en `server/verticals/`. Habilita
  `agenda-estetica` sin duplicar lógica.
- **Reserva pública sin cuenta**: paciente invitado + código `TUR-XXXX`. El
  código es la credencial del turno. Cuentas de paciente y rol profesional
  quedan para prioridad 2.
- **Autenticación**: scrypt de `node:crypto`, sesiones en SQLite y cookie
  httpOnly. Rate limit en memoria (5 fallos/15 min). Sin dependencia de auth
  externa.
- **Contraseña inicial real**: la pide `install.sh`, viaja por archivo temporal
  dentro del volumen y el servidor la borra al crear el administrador. Cambio
  obligatorio al primer login. Recuperación con `./install.sh reset-admin`.
- **Demo**: credenciales visibles solo bajo el login y reset perezoso por día
  comparando `meta.last_demo_reset` con la fecha en
  `America/Argentina/Cordoba`; además `POST /api/demo/reset` protegido con
  `ADMIN_TOKEN`.
- **Seed**: 32 turnos coherentes en 5 especialidades, 2 sedes, 3 consultorios,
  3 solicitudes de espera, un feriado y una licencia. Guardia diaria para que
  siempre exista un turno `en_sala`.
- **Despliegue**: `install.sh` con modos demo/real, puerto libre 8080–8099,
  `.env` idempotente, backup SQLite, recuperación de admin y desinstalación con
  o sin datos. Bind `0.0.0.0`; HTTPS y túnel quedan fuera del contenedor.
- **Hosts**: allowlist opcional por `ALLOWED_HOSTS`; vacío acepta cualquier
  Host. El instalador puede fijar el dominio con `--domain`.
- **Sin mensajería ni datos clínicos**: decisión de alcance y privacidad.
- **Dependencias del host**: `install.sh` instala Docker/Compose si faltan. Si
  ya existen y cumplen los mínimos (Docker 20.10, Compose 2.0) no los toca; solo
  actualiza ante un conflicto, pidiendo confirmación salvo `--yes`.
- **Cambio de modo**: se bloquea sobre una base existente para no mezclar el
  administrador demo con el real. Requiere backup y `uninstall --purge`.
- **Host objetivo**: Debian 13 (Trixie) con systemd. El instalador usa
  `get.docker.com` (repo oficial `trixie`) e instala `docker-compose-plugin`;
  las llamadas a `apt` corren sin interacción (`NEEDRESTART_MODE=a`) para no
  colgarse con `needrestart`.
- **Actualización**: `update.sh` hace `git fetch origin main --tags` y
  `git checkout -f -B main origin/main`; despliega siempre el último commit de
  `main`. Los tags quedan como referencia y rollback. `.env` y `./data` quedan
  intactos.
- **Hosts**: `ALLOWED_HOSTS` incluye el dominio elegido, `localhost`,
  `127.0.0.1` y las IPv4 detectadas en el host. Sin eso, el middleware de Host
  rechazaba los accesos por IP de la red local con 400.
- **Dominio**: se pregunta al instalar con default `agenda.jscompany.com.ar`;
  al actualizar se pregunta si mantenerlo o escribir uno nuevo. En modo no
  interactivo (`--yes` o sin TTY) se conserva el de `.env`.
- **UI del turno**: se reutiliza el modal y los tokens CSS existentes en lugar
  de introducir shadcn/MUI/Radix, que exigirían Tailwind o reescribir el sistema
  visual actual para un solo diálogo. La vista ocupa `100dvh`, usa acciones
  sticky con `safe-area-inset-bottom` y descarga un PNG 1080×1350 generado con
  Canvas nativo. Se usa Lucide React para iconografía; no se agrega backend.
- **Legibilidad**: fondo cálido, alto contraste, fecha completa en palabras, hora
  y código grandes, una sola acción principal y botones de 54 px para personas
  mayores. La imagen replica la misma jerarquía y no incluye el teléfono.
- **Actualización alternativa**: reclonar en `~/agenda-nueva`, copiar `.env` y
  `./data`, bajar el contenedor viejo y reemplazar el directorio. Se documenta
  para fallos de autenticación o árbol sucio; no requiere un script nuevo.
- **Seguridad de turnos**: código de 10 caracteres (≈50 bits) y consulta o
  cancelación con últimos 4 dígitos del teléfono. La lectura pública devuelve
  datos enmascarados y sin teléfono; el código viejo de 4 caracteres sigue
  funcionando si se conoce el teléfono. Rate limit de lectura y escritura.
- **Proxy y sesiones**: `TRUST_PROXY` explícito (`loopback` por defecto), Host
  real para la allowlist, sesiones guardadas como SHA-256 y limpieza de vencidas.
  Cabeceras de seguridad y CSP sin agregar `helmet`.
- **Migraciones**: `PRAGMA user_version` con migraciones ordenadas y backup
  previo con `VACUUM INTO`. La versión 4 agrega índices; la 5 agrega `branding`.
- **Identidad institucional**: escalares en `meta` e imágenes como BLOB en
  `branding`. Se evita una tabla de settings duplicada y el backup de SQLite
  incluye todo. El ticket y la UI usan el nombre/colores reales.
- **Diseño**: se mantiene el sistema propio de tokens y componentes; se agrega
  Lucide React para iconografía. shadcn/MUI/Radix se descartan porque exigirían
  Tailwind o una reescritura general.
- **Versión y firma**: `VERSION` aporta la release y `GIT_COMMIT` el commit;
  JSCompany aparece solo en el pie como desarrollador, nunca como institución.
- **Actualizador seguro**: `update.sh` verifica raíz Git, remoto y cambios
  locales; aborta sin tocar archivos si no es el clon independiente.
- **Contenedor**: si se instala como root se usa UID/GID 1000 y se ajusta el
  volumen; no se ejecuta la app como root.
- **Búsqueda por teléfono**: además del código, el paciente puede buscar turnos
  próximos con el teléfono usado al reservar. Normaliza `+54`, prefijo nacional
  `0`, marcador móvil `9` y separadores; exige 10 dígitos nacionales. La respuesta
  es una lista con código, fecha, hora, profesional y estado, con nombre
  enmascarado y sin teléfono; rate limit. Es un factor de recuperación, no una
  autenticación fuerte: para producción evaluar OTP o atención presencial.
- **CSRF**: token derivado de la sesión, cookie `agenda_csrf` y header
  `x-csrf-token` en mutaciones admin y logout. Se mantiene SameSite/Origin.
- **Release**: tag `consultorios-v0.2.0`; publicación desde
  `git subtree split --prefix=projects/agenda` para que el repositorio
  independiente no anide el `.git` del monorepo.
