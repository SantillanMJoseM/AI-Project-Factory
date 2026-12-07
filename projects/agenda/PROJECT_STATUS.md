# Estado — Agenda Consultorios

- Estado: release `consultorios-v0.1.6` publicada como repositorio privado:
  https://github.com/SantillanMJoseM/agenda
- Destino de despliegue: Debian 13 (Trixie) con systemd.
- Stack: React + Vite + TypeScript, Express, better-sqlite3, un contenedor.
- Datos: SQLite en `./data`, solo ficticios.
- Mensajería e integraciones: desactivadas.
- Demo pública en `agenda.jscompany.com.ar`: pendiente de desplegar.

## Verificado

- 68 tests pasan (`npm test`): lógica compartida, ICS, seed, auth y API.
- `npm run build` pasa (typecheck + Vite).
- Turno a pantalla completa con descarga `.ics`: generación validada por tests
  unitarios (zona horaria, escapado y nombre de archivo). No se pudo ejecutar el
  navegador en este host por bibliotecas del sistema faltantes; la verificación
  visual queda para el servidor o una máquina con navegador.
- Servidor manual en modo demo y real: healthcheck, login, cambio obligatorio y
  consumo del archivo de contraseña inicial verificados con `curl`.
- Backup SQLite probado sobre una base sembrada.
- Instalador probado con un Docker simulado: modos demo/real, elección de
  puerto, `.env`, backup, reset-admin y uninstall --purge.
- Instalador probado además con Docker ausente, Docker 19.03 y Compose
  compatible: instala lo faltante, no toca versiones compatibles y actualiza
  solo ante conflicto.
- URLs de descarga de Docker y Compose verificadas (HTTP 200).
- Debian 13: paquetes `git` y `gh` disponibles en el repositorio oficial y
  Docker publica el repositorio `trixie`; `update.sh` probado con tags
  simulados y con un commit posterior al último tag: siempre despliega el tip
  de `main`.
- Acceso por red local: el instalador detecta las IPv4 del host, las agrega a
  `ALLOWED_HOSTS` y las muestra al final. Probado con Docker simulado, incluido
  el cambio de IP entre instalaciones.
- Dominio: se pregunta al instalar (default `agenda.jscompany.com.ar`) y al
  actualizar se ofrece mantenerlo o cambiarlo; probado con TTY simulado.
- Reclonado sobre una instalación existente: probado con Docker simulado;
  conserva `.env`, modo, puerto, dominio y `./data`.

## Pendiente / bloqueado

- Verificación real con Docker en el servidor: el usuario la ejecutará allí
  porque este host no tiene acceso al daemon.
- Publicar la demo en `agenda.jscompany.com.ar` (requiere túnel/proxy).
- Decidir si el repositorio pasa a público cuando la demo se publique.
- Definir el método de reinicio diario definitivo si la demo pública crece.

## Próximo paso

En el servidor Debian 13:

```bash
cd ~/agenda
./update.sh
```

Si es la primera instalación, clonar el tag `consultorios-v0.1.6` y ejecutar
`./install.sh demo` (pregunta dominio y detecta la IP local).

Verificar reserva pública, código de turno, login admin, agenda y healthcheck.
