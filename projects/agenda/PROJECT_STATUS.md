# Estado — Agenda Consultorios

- Estado: release candidate `consultorios-v0.1.0`; aplicación implementada.
- Stack: React + Vite + TypeScript, Express, better-sqlite3, un contenedor.
- Datos: SQLite en `./data`, solo ficticios.
- Mensajería e integraciones: desactivadas.
- Despliegue público y release en GitHub: pendientes de autorización.

## Verificado

- 59 tests pasan (`npm test`): lógica compartida, seed, auth y API.
- `npm run build` pasa (typecheck + Vite).
- Servidor manual en modo demo y real: healthcheck, login, cambio obligatorio y
  consumo del archivo de contraseña inicial verificados con `curl`.
- Backup SQLite probado sobre una base sembrada.

## Pendiente / bloqueado

- Verificación con Docker bloqueada en este host: el usuario no tiene acceso al
  daemon y `sudo` pide contraseña. Dockerfile, compose e instalador están
  escritos y el instalador pasa `bash -n`, pero falta ejecutarlos en un host con
  Docker.
- Publicar la demo en `agenda.jscompany.com.ar` (requiere túnel/proxy).
- Crear el repositorio independiente y publicar el release (requiere
  credenciales de GitHub del usuario).
- Definir el método de reinicio diario definitivo si la demo pública crece.

## Próximo paso

Ejecutar `./install.sh demo --domain agenda.jscompany.com.ar` en un host con
Docker, verificar el flujo público y el panel, y luego publicar el release.
