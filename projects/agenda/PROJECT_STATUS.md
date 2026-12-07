# Estado — Agenda Consultorios

- Estado: release `consultorios-v0.1.1` publicada como repositorio privado:
  https://github.com/SantillanMJoseM/agenda
- Stack: React + Vite + TypeScript, Express, better-sqlite3, un contenedor.
- Datos: SQLite en `./data`, solo ficticios.
- Mensajería e integraciones: desactivadas.
- Demo pública en `agenda.jscompany.com.ar`: pendiente de desplegar.

## Verificado

- 61 tests pasan (`npm test`): lógica compartida, seed, auth y API.
- `npm run build` pasa (typecheck + Vite).
- Servidor manual en modo demo y real: healthcheck, login, cambio obligatorio y
  consumo del archivo de contraseña inicial verificados con `curl`.
- Backup SQLite probado sobre una base sembrada.
- Instalador probado con un Docker simulado: modos demo/real, elección de
  puerto, `.env`, backup, reset-admin y uninstall --purge.
- Instalador probado además con Docker ausente, Docker 19.03 y Compose
  compatible: instala lo faltante, no toca versiones compatibles y actualiza
  solo ante conflicto.
- URLs de descarga de Docker y Compose verificadas (HTTP 200).

## Pendiente / bloqueado

- Verificación real con Docker en el servidor: el usuario la ejecutará allí
  porque este host no tiene acceso al daemon.
- Publicar la demo en `agenda.jscompany.com.ar` (requiere túnel/proxy).
- Decidir si el repositorio pasa a público cuando la demo se publique.
- Definir el método de reinicio diario definitivo si la demo pública crece.

## Próximo paso

En el servidor con Docker:

```bash
./install.sh demo --domain agenda.jscompany.com.ar
```

Verificar reserva pública, código de turno, login admin, agenda y healthcheck.
