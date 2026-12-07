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
  Canvas nativo: sin dependencias nuevas ni cambios de backend.
- **Legibilidad**: fondo cálido, alto contraste, fecha completa en palabras, hora
  y código grandes, una sola acción principal y botones de 54 px para personas
  mayores. La imagen replica la misma jerarquía y no incluye el teléfono.
- **Actualización alternativa**: reclonar en `~/agenda-nueva`, copiar `.env` y
  `./data`, bajar el contenedor viejo y reemplazar el directorio. Se documenta
  para fallos de autenticación o árbol sucio; no requiere un script nuevo.
- **Release**: tag `consultorios-v0.1.7`; publicación desde
  `git subtree split --prefix=projects/agenda` para que el repositorio
  independiente no anide el `.git` del monorepo.
