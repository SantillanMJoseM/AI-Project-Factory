# 07 — Resultados de QA

**Fecha:** 2026-12-07.
**Entorno:** Debian 13 (Trixie), Node 22.14.0, npm 10.9.2, Docker CLI
26.1.5, Compose 2.26.1. Daemon Docker no disponible.
**Base de pruebas:** SQLite `:memory:` y bases temporales; no se tocó una base
real ni el volumen `./data`.

---

## 1. Verificaciones automáticas

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa, sin errores |
| `npx vitest run` | **92 tests, 8 archivos, todos pasan** |
| `npm run build` | Pasa; `dist/assets/index-*.js` y CSS generados |
| `npm audit --omit=dev` | 0 vulnerabilidades de producción |
| `bash -n install.sh update.sh` | Sintaxis OK |

Archivos de test:

- `server/app.test.ts` — 24 tests
- `server/auth.test.ts` — 6
- `server/db.test.ts` — 2
- `server/verticals/consultorios.test.ts` — 24
- `src/shared/logic.test.ts` — 19
- `src/shared/color.test.ts` — 4
- `src/ticket-image.test.ts` — 2

---

## 2. Escenarios de seguridad probados

| Escenario | Resultado |
|---|---|
| Código nuevo | Formato `TUR-` + 10 caracteres; 50 bits |
| `GET` de turno | Nombre enmascarado (`Ana P.`), teléfono vacío |
| Lookup con teléfono correcto | 200, nombre completo |
| Lookup/cancelación con teléfono incorrecto | 404 |
| Cancelación con teléfono correcto | 200; libera el horario |
| 61 lecturas públicas | La número 61 devuelve 429 |
| `X-Forwarded-For` en login | No reinicia el límite; sexto intento 429 |
| `Host` falso + `X-Forwarded-Host` permitido | 400 |
| `Host` permitido | 200 |
| CRUD con hora `9:00` | 400 |
| CRUD con hora invertida | 400 |
| CRUD con superposición | 409 |
| CRUD con duración 0 | 400, no 500 |
| Color principal blanco | 400 por contraste |
| Imagen SVG | 400 por formato |
| Sesión en base | Hash SHA-256, no el token de la cookie |
| Health con base cerrada | 503 |
| Cabeceras | `nosniff`, `DENY`, CSP con `frame-ancestors 'none'` |

---

## 3. Escenarios de identidad probados

El modelo de producto es **una instalación por establecimiento**. No se diseña
multi-tenant. Para validar los dos escenarios se usaron bases separadas.

Prueba de instancias independientes (`san-martin.db` y `norte.db`):

```text
A: Consultorios San Martín · #0e7490 / #a6532f · opacidad 10
B: Sanatorio del Norte    · #7c3aed / #b45309 · opacidad 18
```

Cada base conserva su propia identidad; ninguna pisa a la otra.

Prueba de punta a punta contra un servidor real en `127.0.0.1:8085`, con una base
temporal:

```text
brand PUT 200 · nombre "Consultorios San Martín"
logo PUT 200 · hasLogo true
watermark PUT 200 · hasWatermark true
config.brand.name "Consultorios San Martín"
config.brand.primary "#0e7490" · secondary "#a6532f" · opacity 10
GET /api/public/branding/logo 200 · image/png
código TUR-E85Q2Q3ZJQ
GET turno: "Ana P.", teléfono ""
lookup con 0000: 404
lookup con 0101: 200 · "Ana Pérez"
cancel con 0101: 200
health 200 · CSP presente
reinicio con la misma base: "Sanatorio del Norte" persiste
```

Ese e2e cambió de A a B en la misma base temporal por comodidad de prueba; **no
es el modelo de producción**. La prueba de instancias independientes es la que
valida el escenario real.

Render PNG:

- `ticket-brand.png`: “Consultorios San Martín”, modo real, sin “Datos
  ficticios”, sin JSCompany.
- `ticket-demo.png`: “Sanatorio del Norte”, colores distintos y aviso demo.
- Ambos sin desbordes con textos normales y largos.

---

## 4. Actualizador

Pruebas con repositorios Git simulados:

| Caso | Resultado |
|---|---|
| Repo standalone con cambios locales versionados | Aborta, no modifica |
| Subcarpeta de monorepo | Aborta con mensaje de repositorio mayor |
| Remoto distinto | Aborta |
| Remoto correcto y árbol limpio | No se ejecutó el fetch real para no desplegar |

El script ahora usa `git checkout -B` sin `-f`.

---

## 5. Instalador

Prueba con Docker simulado:

```text
modo: demo · puerto: 8094 · hosts: test.local,localhost,127.0.0.1,...
APP_UID=1000
APP_GID=1000
TRUST_PROXY=loopback
APP_VERSION=0.2.0
GIT_COMMIT=local
```

- El `.env` conserva dominio, puerto y hosts.
- El instalador usa UID 1000 si se ejecuta como root (no probado como root real
  en este host).
- No se ejecutó una instalación real con daemon Docker.

---

## 6. Migraciones

`server/db.test.ts`:

- Base nueva: `user_version=5`, tabla `branding`, índices
  `idx_appointments_status`, `idx_waitlist_date`, `idx_sessions_expires`.
- Base existente con `user_version=0`: se migra a 5 y deja
  `backups/agenda-pre-migration-*.db`.

El backup se genera con `VACUUM INTO` antes de aplicar migraciones.

---

## 7. Responsive y navegador

- Se revisaron los breakpoints 980/640/420 y las reglas de grilla, tablas con
  scroll y ticket full-screen.
- **No se pudo ejecutar un navegador real** en este host: Chromium requiere
  bibliotecas del sistema que no están instaladas y no hay daemon Docker para
  levantar la imagen.
- La verificación visual final (desktop/tablet/móvil) queda pendiente en el
  servidor o en una máquina con navegador.
- El PNG del ticket sí se renderizó y revisó con Canvas de Node.

---

## 8. Riesgos residuales

| Riesgo | Nivel | Nota |
|---|---|---|
| Sin prueba visual en navegador | Medio | Puede haber detalles de espaciado o foco en móvil |
| Rate limit en memoria | Bajo | Tiene máximo de claves y limpieza; no se comparte entre instancias |
| CSRF | Bajo | Token explícito en cookie/header + SameSite/Origin |
| Circuito de estados libre | Medio | El admin puede saltar estados; no hay máquina de transiciones |
| Lista de espera manual | Bajo | No se convierte automáticamente en turno |
| Integraciones ausentes | Bajo | Fuera de alcance declarado |
| Backup manual | Medio | No hay cron; el operador debe programarlo |
| Logo en ticket depende de carga | Bajo | Si falla, el ticket sigue sin logo |

---

## 9. Conclusión

Los P0 de seguridad quedaron implementados y cubiertos por tests. La identidad
institucional persiste, se previsualiza y se aplica sin recompilar; el ticket usa
la identidad real y JSCompany solo aparece en el pie. La deuda principal es la
verificación visual en navegador y la operación real con Docker/backups.
