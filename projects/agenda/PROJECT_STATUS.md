# Estado — Agenda Consultorios

- Estado: release `consultorios-v0.2.0` preparada en el monorepo; pendiente de
  publicar y desplegar.
- Destino de despliegue: Debian 13 (Trixie) con systemd.
- Stack: React + Vite + TypeScript, Express, better-sqlite3, Lucide React, un
  contenedor.
- Datos: SQLite en `./data`; demo ficticia, modo real con nombre y teléfono.
- Mensajería e integraciones: desactivadas por alcance.
- Demo pública en `agenda.jscompany.com.ar`: pendiente de desplegar.

## Verificado

- 105 tests pasan (`npm test`): lógica, teléfonos, imagen, seed, auth, seguridad,
  CRUD, migraciones, branding, búsqueda por teléfono y API.
- `npm run build` pasa (typecheck + Vite).
- `npm audit --omit=dev` reporta 0 vulnerabilidades.
- Código de turno de 10 caracteres; consulta y cancelación con últimos 4 dígitos
  del teléfono; búsqueda de turnos próximos por teléfono con datos enmascarados.
- Rate limit de lectura y escritura con máximo de claves y limpieza de vencidas;
  `trust proxy` explícito; Host real; sesiones hasheadas; CSRF en mutaciones
  admin; cabeceras de seguridad y CSP.
- Migraciones versionadas (4 y 5) con backup previo; probado sobre una base
  existente y una nueva.
- CRUD admin validado: horarios, duraciones, relaciones y solapamientos;
  errores 400/409 en lugar de 500.
- Identidad institucional persistente: nombre, info, logo, marca de agua,
  opacidad, color principal y secundario; probado por API y render PNG.
- Ticket PNG con identidad del establecimiento y sin “Datos ficticios” en modo
  real; JSCompany solo en el pie con versión y commit.
- `update.sh` aborta en monorepo, remoto incorrecto o cambios locales
  versionados; probado con repositorios simulados.
- Instalador con `TRUST_PROXY`, `APP_VERSION`, `GIT_COMMIT` y UID no root si se
  ejecuta como root; probado con Docker simulado.
- Acceso por red local, dominio, reclonado y backup conservan la configuración.
- Servidor manual demo/real, healthcheck, login y cambio obligatorio verificados
  con `curl`.

## Pendiente / bloqueado

- Verificación visual en navegador real: este host no tiene las bibliotecas del
  sistema para Chromium. El CSS y el PNG se validaron por build y render.
- Verificación real con Docker en el servidor: el usuario la ejecutará allí
  porque este host no tiene daemon.
- Publicar la demo en `agenda.jscompany.com.ar` (requiere túnel/proxy).
- Decidir si el repositorio pasa a público cuando la demo se publique.
- Integraciones Mercado Pago, Chatwoot, WAHA/WhatsApp y mensajería: fuera de
  alcance hasta una fase nueva.

## Próximo paso

En el servidor Debian 13:

```bash
cd ~/agenda
./update.sh
```

Si es la primera instalación, clonar el tag `consultorios-v0.2.0` y ejecutar
`./install.sh demo` (pregunta dominio y detecta la IP local).

Verificar reserva, consulta con teléfono, identidad institucional, ticket PNG y
healthcheck.

Documentación de esta fase:

- `04_IMPLEMENTACION_SEGURIDAD.md`
- `05_IDENTIDAD_INSTITUCIONAL.md`
- `06_SISTEMA_DISENO.md`
- `07_RESULTADOS_QA.md`
