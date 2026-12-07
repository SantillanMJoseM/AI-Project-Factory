# Agenda Consultorios

Demo funcional y base autoalojable para la agenda de un sanatorio o consultorio
externo: turnos públicos sin cuenta, panel administrador, varias especialidades,
profesionales, sedes y consultorios.

Proyecto demostrativo de **JSCompany**. Usa datos ficticios, no contiene
historial clínico y no envía mensajes ni recordatorios.

Cada establecimiento usa una **instancia independiente**: su propia base
`data/agenda.db`, su `.env`, su dominio y sus backups. El sistema no es
multi-tenant.

- Dominio previsto para la demo: `agenda.jscompany.com.ar` (pendiente de publicar).
- Release: `consultorios-v0.2.0` (preparada; tag pendiente).

## Qué incluye

- Reserva pública por especialidad → profesional → práctica → fecha → horario.
- Código de turno de 10 caracteres para consultar y cancelar sin registrarse.
- Consulta protegida con código + últimos 4 dígitos del teléfono.
- Recuperación por teléfono: lista turnos próximos con datos mínimos y permite
  abrir el turno completo. Normaliza `+54`, prefijo nacional `0`, marcador móvil
  `9` y separadores; exige 10 dígitos nacionales y no modifica el teléfono
  almacenado.
- Consulta de turno a pantalla completa, optimizada para móvil y personas
  mayores, con descarga del turno como imagen PNG de 1080×1350.
- Identidad institucional configurable: nombre, logotipo, marca de agua,
  opacidad, color principal, color secundario e información complementaria.
- Firma discreta de JSCompany en el pie, con versión y commit dinámicos.
- Lista de espera cuando no hay disponibilidad.
- Panel administrador con login, dashboard, agenda diaria por profesional,
  turnos, configuración, identidad, lista de espera, auditoría y seguridad.
- Estados: pendiente, confirmada, en sala, atendida, ausente y cancelada.
- Sedes, consultorios, especialidades, profesionales, prácticas, horarios y
  excepciones (feriados/licencias).
- Validación de superposiciones, horario de atención y coherencia estado/fecha.
- Migraciones versionadas con backup previo y recuperación.
- Reinicio diario automático en modo demo (zona `America/Argentina/Cordoba`).
- Un contenedor Docker + volumen `./data` con SQLite.

## Stack

React + Vite + TypeScript · Express · better-sqlite3 · sesiones en base con
cookie httpOnly · scrypt para contraseñas.

## Diseño y accesibilidad

- Se mantiene el sistema propio de componentes y tokens (botones, tarjetas,
  campos, tablas, modal). No se incorpora shadcn/MUI/Radix porque exigirían
  Tailwind o una reescritura completa para un conjunto acotado de pantallas.
- Se agregó **Lucide React** para iconografía consistente y liviana. Es la única
  dependencia nueva y se usa en navegación, acciones y estados.
- La paleta base es neutral; el color principal y el secundario se aplican en
  tiempo de ejecución desde la identidad institucional. El sistema calcula
  variantes oscuras y suaves y valida contraste mínimo con blanco.
- Tokens centralizados de color, tipografía, espaciado, radios, sombras y
  estados. La documentación está en `06_SISTEMA_DISENO.md`.
- Accesibilidad: foco visible, modal con trampa y restauración de foco, botones
  de al menos 44 px, etiquetas asociadas, contraste validado y `prefers-reduced-motion`.
- La vista del turno usa un fondo cálido, tarjetas claras y la jerarquía de la
  institución. La imagen descargada replica la misma identidad en un PNG de
  1080×1350, sin teléfono y sin la firma de JSCompany como institución.

## Instalación

Destino: **Debian 13 (Trixie)**, amd64 o arm64, con systemd y conexión a
internet. Mínimo recomendado: 1 GB de RAM y 2 GB de disco libres. El instalador
elige un puerto libre entre 8080 y 8099; para publicar por dominio, un proxy o
túnel debe apuntar a ese puerto.

`install.sh` comprueba e instala lo que falte (`curl`, `git`, `gh`, Docker
Engine y el plugin Compose). No duplica ni actualiza versiones compatibles: solo
actualiza si Docker es anterior a 20.10 o Compose a 2.0, y pide confirmación
(salvo `--yes`).

### Debian 13: primera instalación

> La release `v0.2.0` está preparada y validada, pero todavía no tiene tag ni
> release publicada. Hasta que se publique, usá `main` o el commit validado;
> no ejecutes `git checkout consultorios-v0.2.0` porque el tag no existe.

El repositorio es privado, así que el clon requiere `gh` autenticado. Como
`root` (o con `sudo` delante de `apt-get`):

```bash
apt-get update
apt-get install -y git gh ca-certificates curl
gh auth login                 # device code en https://github.com/login/device
gh auth setup-git             # credencial para los git fetch posteriores
gh repo clone SantillanMJoseM/agenda ~/agenda
cd ~/agenda
git checkout main
./install.sh demo
```

El instalador pregunta el dominio público con `agenda.jscompany.com.ar` como
valor por defecto (Enter lo acepta; `--domain otro.com` lo define sin preguntar)
y agrega automáticamente las IPv4 locales a `ALLOWED_HOSTS`, para que la app sea
accesible desde la red local y desde el contenedor del túnel.

Eso construye la imagen, elige un puerto libre entre 8080 y 8099, escribe
`.env`, levanta el contenedor y espera el healthcheck. Si Docker es anterior a
20.10 o Compose a 2.0, pide confirmación para actualizarlos (o usá `--yes`).

Si preferís no ejecutar `get.docker.com`, instalá Docker desde el repositorio
oficial de Debian 13 antes de `./install.sh`:

```bash
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian trixie stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
```

El contenedor usa `restart: unless-stopped`, así que vuelve a levantar solo
después de un reinicio del servidor. El usuario que ejecuta `install.sh` debe
poder usar Docker; si no sos root, agregalo al grupo:

```bash
usermod -aG docker "$USER"
newgrp docker
```

### Debian 13: actualización

```bash
cd ~/agenda
./install.sh backup      # solo si usás modo real
./update.sh
```

`update.sh` ejecuta `git fetch origin main --tags`, pasa a `main` con
`git checkout -f -B main origin/main` y corre `install.sh`, que reconstruye la
imagen y reinicia el contenedor. No toca `.env` ni `./data`. Al actualizar
pregunta si mantenés el dominio actual o escribís uno nuevo (Enter mantiene).

Los mismos pasos, explícitos:

```bash
cd ~/agenda
git fetch origin main --tags
git checkout -f -B main origin/main
./install.sh demo
```

Si `git fetch` falla por autenticación:

```bash
gh auth login
gh auth setup-git
```

Si el contenedor no queda saludable:

```bash
docker compose logs --tail=100 agenda
```

Para volver a un release anterior:

```bash
git checkout -f consultorios-v0.1.7
./install.sh demo
```

### Debian 13: actualizar clonando de nuevo

Si `update.sh` falla por autenticación, si el clon quedó con cambios locales o
si preferís partir de un árbol limpio, podés clonar otra vez sin perder la
configuración ni los datos. Lo que importa son `.env` y `./data`, no el clon
viejo. El procedimiento no deja dos contenedores escuchando el mismo puerto.

1. Guardá un backup (modo real) y bajá el contenedor actual:

```bash
cd ~/agenda
./install.sh backup
./install.sh uninstall
```

`uninstall` sin `--purge` conserva `.env` y `./data`.

2. Cloná el release en una carpeta nueva:

```bash
cd ~
gh repo clone SantillanMJoseM/agenda agenda-nueva
cd agenda-nueva
git checkout main
```

3. Copiá la configuración y los datos:

```bash
cp ~/agenda/.env ~/agenda-nueva/.env
cp -a ~/agenda/data ~/agenda-nueva/
```

4. Reemplazá la carpeta vieja (queda como respaldo):

```bash
cd ~
mv agenda agenda.viejo
mv agenda-nueva agenda
```

5. Instalá sin indicar modo. Lo infiere de `.env` (demo o real), conserva el
   puerto y pregunta si mantenés el dominio actual:

```bash
cd ~/agenda
./install.sh
```

6. Verificá antes de borrar el respaldo:

```bash
docker compose ps
curl -fsS "http://127.0.0.1:$(grep '^HOST_PORT=' .env | cut -d= -f2)/api/health"
```

Si algo falla, volvé al clon anterior:

```bash
cd ~/agenda
./install.sh uninstall
cd ~
mv agenda agenda.fallida
mv agenda.viejo agenda
cd agenda
./install.sh
```

Cuando confirmes que la instalación nueva funciona:

```bash
rm -rf ~/agenda.viejo ~/agenda.fallida
```

No copies `data/` mientras el contenedor viejo está escribiendo. Por eso el
primer paso es `uninstall`: evita dos procesos sobre la misma base.

### Comandos

```bash
./install.sh real --domain agenda.jscompany.com.ar   # instalación privada
./install.sh backup                                  # copia en ./data/backups
./install.sh reset-admin                             # recuperar acceso
./install.sh uninstall                               # conserva ./data
./install.sh uninstall --purge                       # borra todo (pide confirmación)
```

### Verificación en Debian 13

```bash
cd ~/agenda
docker compose ps
grep -E 'PUBLIC_DOMAIN|ALLOWED_HOSTS' .env
curl -fsS "http://127.0.0.1:$(grep '^HOST_PORT=' .env | cut -d= -f2)/api/health"
docker compose logs --tail=50 agenda
```

Para comprobar el acceso desde otra máquina de la red local, usá la IP que el
instalador imprime al final (`red local: http://<IP>:<puerto>`) o:

```bash
hostname -I
curl -fsS "http://<IP-LAN>:<HOST_PORT>/api/health"
```

Si Docker no está corriendo después de un reinicio:

```bash
systemctl status docker
systemctl enable --now docker
docker compose up -d
```

Si el servidor tiene firewall (nftables/ufw), dejá abierto solo 80/443 para el
túnel. Para acceder desde la red local, permití el puerto de la app
(`HOST_PORT`) únicamente a la LAN; no lo expongas a internet.

### Modos

| | Demo | Real |
|---|---|---|
| Datos | Ficticios, se reinician cada día | Persisten |
| Credenciales bajo el login | Sí (`admin` / `Demo1234!`) | No |
| Contraseña inicial | Fija de demo | La elegís en el instalador |
| Cambio obligatorio al primer ingreso | No | Sí |
| `POST /api/demo/reset` | Habilitado con `ADMIN_TOKEN` | 404 |

En modo real la contraseña se pasa al contenedor por archivo temporal y se borra
al arrancar. Si se pierde, `./install.sh reset-admin` genera una temporal y la
muestra en la consola.

No se puede cambiar de modo sobre una base existente. Para pasar de demo a real
(o al revés), hacé `./install.sh backup` y después
`./install.sh uninstall --purge` antes de reinstalar.

### Configuración (`.env`)

| Variable | Uso |
|---|---|
| `DEMO_MODE` | `1` demo, `0` real |
| `HOST_PORT` | Puerto publicado en el host |
| `ALLOWED_HOSTS` | Lista separada por comas; vacío = acepta cualquier Host |
| `PUBLIC_DOMAIN` | Dominio elegido en la instalación (se conserva al actualizar) |
| `ADMIN_TOKEN` | Token para `POST /api/demo/reset` (header `x-admin-token`) |
| `TZ_NAME` | Zona horaria, por defecto `America/Argentina/Cordoba` |
| `TRUST_PROXY` | Proxy de confianza: `loopback` por defecto; usar la IP del proxy si no es local |
| `APP_VERSION` | Versión de release escrita por `install.sh` desde `VERSION` |
| `GIT_COMMIT` | Commit corto tomado por `install.sh` desde Git |
| `APP_UID` / `APP_GID` | UID/GID con el que corre el contenedor; si se instala como root se usa 1000 |

Si la demo se publica con Cloudflare Tunnel desde otra máquina, el túnel debe
apuntar a `http://<host>:<HOST_PORT>` y `ALLOWED_HOSTS` debe incluir el dominio.
El contenedor escucha en `0.0.0.0`.

### Proxy confiable (`TRUST_PROXY`)

Valores admitidos:

- `loopback` (default): confía en un proxy que corre en el mismo host.
- Una IP o CIDR, por ejemplo `172.18.0.2` o `172.18.0.0/16`: confía en ese
  proxy/contenedor.
- Un número de hops, por ejemplo `1`: solo si **todos** los proxies de esa cadena
  son confiables.
- Vacío o `false`: no confía en cabeceras reenviadas.
- `true` **no** se acepta; se interpreta como `false` para evitar una
  configuración abierta.

Si el túnel o proxy está en otro contenedor, usá su IP/CIDR, no `loopback`. No
uses `1` si la app está expuesta directamente a internet. El proxy debe
sobrescribir `X-Forwarded-For` y `X-Forwarded-Host`, no solo agregarlos.

## Identidad institucional

En el panel, pestaña **Identidad**, se configura sin recompilar:

- Nombre del sanatorio o consultorio.
- Información complementaria (dirección, teléfono, horarios o mensaje breve).
- Logotipo PNG/JPEG (máximo 512 KB, entre 16 y 2000 px por lado).
- Marca de agua PNG/JPEG con opacidad de 0 a 100 %.
- Color principal y color secundario, validados por contraste con blanco.

La vista previa se actualiza antes de guardar. Los cambios se aplican al sitio
público, al ticket, al login y al panel. La marca de agua queda detrás del
contenido, no reemplaza el fondo de los formularios.

La configuración escalar se guarda en `meta`; las imágenes se guardan como BLOB
en la tabla `branding`. Ambas forman parte de `data/agenda.db` y de los backups.

Ejemplos:

| Institución | Nombre | Color principal | Color secundario |
|---|---|---|---|
| Consultorio | Consultorios San Martín | `#0e7490` | `#a6532f` |
| Sanatorio | Sanatorio del Norte | `#7c3aed` | `#b45309` |

JSCompany no aparece como marca principal, en el encabezado ni en el ticket.
Solo se muestra en el pie como desarrollador tecnológico, con la versión y el
commit dinámicos:

```text
Desarrollado por JSCompany | v0.2.0 | Commit abc1234
```

Si el commit no está disponible, se muestra una indicación neutral.

## Desarrollo local

Requiere Node.js 22.

```bash
npm install
npm run dev:api     # API en http://localhost:8080
npm run dev         # Vite en http://localhost:5173 (proxy /api)
```

Producción local:

```bash
npm run build
npm start
```

Sin variables de entorno arranca en modo real con la base en `data/agenda.db` y
genera una contraseña temporal en consola si no existe administrador.

## Pruebas

```bash
npm test        # 105 tests: lógica, teléfonos, seguridad, identidad, migraciones y API
npm run build   # typecheck + build de producción
```

## Estructura

```
src/shared/          lógica, tipos y color compartidos
src/public/          sitio público de reserva
src/admin/           panel administrador, incluida Identidad institucional
src/branding.ts      aplicación de la paleta y URLs de imágenes
src/ticket-image.ts  comprobante PNG con identidad del establecimiento
server/app.ts        API Express
server/db.ts         esquema, migraciones, seed y reset diario
server/auth.ts       scrypt, hash de sesión, política y rate limit
server/validation.ts validación del CRUD administrativo
server/branding.ts   identidad, imágenes y validación de logos
server/verticals/    configuración y datos del vertical consultorios
install.sh           instalador, backup, recuperación y desinstalación
update.sh            actualiza el clon independiente de agenda
VERSION              versión de release usada por el pie y la imagen
```

La lógica de agenda y el esquema son compartidos; cada vertical aporta su
configuración y seed en `server/verticals/`. La próxima vertical prevista es
`agenda-estetica`, sin duplicar el núcleo.

## API principal

- `GET /api/config`, `/api/public/categories|locations|professionals|services`
- `GET /api/public/availability?professionalId=&serviceId=&date=`
- `POST /api/public/appointments` → devuelve `code`
- `GET /api/public/appointments/:code` → vista enmascarada, sin teléfono
- `POST /api/public/appointments/lookup` → código + últimos 4 dígitos
- `POST /api/public/appointments/by-phone` → teléfono argentino de 10 dígitos;
  solo turnos próximos y datos enmascarados
- `POST /api/public/appointments/:code/cancel` → código + últimos 4 dígitos
- `POST /api/public/waitlist`
- `GET /api/public/branding/:kind` → logotipo o marca de agua
- `POST /api/auth/login|logout|change-password`, `GET /api/auth/me`
- `GET /api/admin/dashboard|appointments|waitlist|audit|branding`
- `PUT /api/admin/branding`, `PUT|DELETE /api/admin/branding/:kind`
- CRUD en `/api/admin/{locations,rooms,categories,professionals,services,schedules,exceptions}`
- `PATCH /api/admin/appointments/:id`
- `GET /api/health`

## Seguridad y límites conocidos

- En modo demo los datos son ficticios. En modo real se guardan nombre y
  teléfono del paciente; no hay historial clínico ni diagnósticos.
- El código de turno tiene 10 caracteres aleatorios (≈50 bits) y la consulta o
  cancelación requiere además los últimos 4 dígitos del teléfono.
- La búsqueda por teléfono es un factor de recuperación: devuelve solo turnos
  próximos, nombre enmascarado y sin teléfono. Quien conozca el teléfono puede
  ver los códigos; para producción evaluar OTP o atención presencial.
- La lectura pública tiene rate limit; también las escrituras y el login. El
  limitador tiene un máximo de claves y limpia entradas vencidas.
- `TRUST_PROXY` es explícito (`loopback` por defecto); la allowlist usa el
  header `Host` real y no confía en `X-Forwarded-Host` de cualquier cliente.
- Sesiones guardadas como hash SHA-256; las vencidas se limpian al abrir la base.
- Mutaciones administrativas y logout requieren un token CSRF (cookie + header
  `x-csrf-token`) además de `SameSite=Lax` y la validación de Origin.
- Cabeceras `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy` y CSP con `frame-ancestors 'none'`.
- Migraciones versionadas con backup previo en `data/backups/`.
- Cookie de sesión `httpOnly` + `SameSite=Lax`; la cookie CSRF es legible por el
  frontend para enviar el header. HTTPS queda a cargo del proxy/túnel.
- `update.sh` solo funciona en el clon independiente de agenda; aborta si
  detecta un monorepo, un remoto distinto o cambios locales versionados.
- No hay envío de email/SMS/WhatsApp, cobros ni cuentas de pacientes.
- El rol de profesional y la multi-sede avanzada están fuera de este release.

## Restaurar una copia

```bash
./install.sh uninstall
cp data/backups/agenda-<fecha>.db data/agenda.db
rm -f data/agenda.db-wal data/agenda.db-shm
docker compose up -d
```
