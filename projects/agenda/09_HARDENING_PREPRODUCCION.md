# 09 — Hardening y validación preproducción (0.2.1)

**Fecha:** 2026-12-07.
**Directorio:** `/home/developer02/projects/AI-Project-Factory/projects/agenda`.
**Raíz Git:** `/home/developer02/projects/AI-Project-Factory`.
**Base:** commit `88b519d` (validado en `08_VALIDACION_COMMIT_88B519D.md`).
**Commit de hardening:** `7cd8c30`.
**Resultado:** **APROBADO CON OBSERVACIONES**.

No se crearon tags ni releases. No se desplegó. No se ejecutaron migraciones
sobre bases reales. Los 99 cambios externos del monorepo siguen intactos.

---

## 1. Punto de partida y estado

```text
pwd: /home/developer02/projects/AI-Project-Factory/projects/agenda
raíz Git: /home/developer02/projects/AI-Project-Factory
rama: main
base: 88b519d
hardening: 7cd8c30
cambios externos: 99 (intactos)
cambios en agenda al cerrar el bloque: 0
```

Se partió de los hallazgos O1–O8 del informe 08:

| Hallazgo | Estado en 0.2.1 |
|---|---|
| O1 tag `v0.2.0` inexistente | Documentación corregida; tag sigue sin crear por restricción |
| O2 textos largos en PNG | Corregido con ajuste/wrap/elipsis |
| O3 rate limit sin techo | Corregido con máximo de claves y limpieza |
| O4 sin CSRF explícito | Corregido con token cookie/header |
| O5 parser JPEG | Corregido con longitud mínima de SOF |
| O6 `TRUST_PROXY=true` | Documentado; comportamiento seguro |
| O7 sin navegador/Docker | Documentado; sigue pendiente por entorno |
| O8 máquina de estados | Fuera de alcance; no se tocó |

---

## 2. A. Ticket PNG adaptativo

### Cambios

- `src/ticket-image.ts`:
  - nuevo `wrapText` para dividir por palabras y cortar palabras largas;
  - nuevo `drawAdaptive` para nombres institucionales de hasta 3 líneas;
  - `drawFitted` ahora agrega elipsis si el texto no entra ni al tamaño mínimo;
  - el nombre institucional usa hasta 3 líneas y desplaza el bloque superior
    (`shift` 0/34/60) y reduce el espacio entre filas (`rowGap` 100/85/80) para
    no superponer;
  - paciente, profesional, práctica, lugar e información institucional usan
    ajuste + elipsis, sin desbordar.
- `src/ticket-image.test.ts`: test de un nombre de 120 caracteres; verifica que
  se divide en líneas que entran en el ancho.

### Evidencia

- Render real con nombre de 120 caracteres y info de 300:
  - nombre en 3 líneas, completo dentro de la tarjeta;
  - info en una línea con elipsis;
  - sin superposición con fecha, hora, datos ni código.
- Test: `parte un nombre institucional de 120 caracteres sin desbordar`.
- Imagen revisada: `/tmp/opencode/ui-test/ticket-long-120.png` (evidencia local
  de QA, fuera del repo).

### Resultado

**Corregido.** El ticket mantiene 1080×1350 y no desborda con los máximos
permitidos por la API.

---

## 3. B. Rate limiting acotado

### Cambios

- `server/auth.ts`:
  - `LoginLimiter` acepta `maxKeys` (default 5000);
  - `prune()` elimina claves vencidas y, si sigue por encima del máximo, las más
    antiguas;
  - `size` expuesto para pruebas.
- `server/app.ts` mantiene los límites: login 5/15 min, escritura 30/10 min,
  lectura 60/10 min.

### Evidencia

- Test: `limita la cantidad de claves almacenadas` (máximo 2, tres claves →
  queda ≤ 2).
- Test: `limpia claves vencidas antes de expulsar las nuevas`.
- No se agregó Redis ni otra dependencia. La arquitectura es una instancia por
  establecimiento; el límite en memoria es suficiente. Si se escala a varias
  instancias, se moverá al proxy o a un store compartido.

### Resultado

**Corregido** para el modelo actual de una instancia.

---

## 4. C. CSRF

### Análisis

El modelo previo usaba `SameSite=Lax` + validación de `Origin`. El riesgo
residual era un navegador que no enviara `Origin` o un cambio de configuración
de cookies. Se decidió agregar protección explícita sin sumar dependencias.

### Implementación

- `server/auth.ts`: `csrfToken(sessionToken)` deriva un token con SHA-256.
- `server/app.ts`:
  - login setea cookie `agenda_csrf` (no httpOnly, SameSite=Lax, secure según
    request) y la sesión sigue httpOnly;
  - `requireAdmin` exige `x-csrf-token` en mutaciones `/api/admin/*` y
    `/api/auth/change-password`;
  - compara header, cookie y token derivado de la sesión;
  - logout limpia ambas cookies.
- `src/api.ts`: para métodos no GET/HEAD/OPTIONS lee `agenda_csrf` y envía
  `x-csrf-token`.
- No se modificó el esquema ni se agregó una tabla.

### Pruebas

- `rejects admin mutations without a CSRF token` → 403.
- `rejects admin mutations with a wrong CSRF token` → 403.
- `accepts admin mutations with the CSRF token` → 201.
- Los tests existentes de admin usan el header y siguen pasando.

### Resultado

**Corregido.** El logout no exige CSRF (riesgo bajo de cierre de sesión forzado);
se documenta como observación menor.

---

## 5. D. Parser JPEG

### Cambios

- `server/branding.ts`:
  - un SOF con `length < 7` se rechaza;
  - el parser se envuelve en `try/catch` y devuelve `BrandError` (400), no 500;
  - se mantienen límites de 512 KB y 16–2000 px.
- `server/branding.test.ts`:
  - PNG 16×16 válido;
  - SVG rechazado;
  - JPEG truncado rechazado;
  - SOF con longitud menor a la mínima rechazado;
  - dimensiones 8×8 rechazadas.

### Resultado

**Corregido.** Los casos malformados devuelven 400.

---

## 6. E. TRUST_PROXY

Documentado en `README.md`:

- `loopback` (default) para proxy local;
- IP/CIDR para proxy en otro contenedor/host;
- número de hops solo si toda la cadena es confiable;
- vacío/`false` no confía;
- `true` no se acepta y se interpreta como `false`.

Se mantiene el comportamiento seguro ante valores inválidos. No se cambió la
arquitectura.

---

## 7. F. Release y documentación

- `README.md` ya no indica `git checkout consultorios-v0.2.0` porque el tag no
  existe. Usa `main` y aclara que la release está preparada pero no publicada.
- `PROJECT_STATUS.md` dice “preparada; pendiente de publicar y desplegar”.
- No se creó tag ni release, respetando la restricción.
- La instalación local desde esta ruta es reproducible con `./install.sh demo`.
- Para un clon remoto, primero hay que publicar `main`/el tag; hasta entonces el
  remoto sigue en la versión anterior.

---

## 8. Validación visual

### Intento de navegador real

No hay navegador instalado en el host. Se intentó usar Chromium de Playwright,
pero faltan bibliotecas del sistema. No se instalaron globalmente.

Librerías faltantes detectadas:

```text
libX11.so.6, libXcomposite.so.1, libXdamage.so.1, libXext.so.6,
libXfixes.so.3, libXrandr.so.2, libasound.so.2, libatk-1.0.so.0,
libatk-bridge-2.0.so.0, libatspi.so.0, libcairo.so.2, libcups.so.2,
libgbm.so.1, libgio-2.0.so.0, libglib-2.0.so.0, libgobject-2.0.so.0,
libnspr4.so, libnss3.so, libnssutil3.so, libpango-1.0.so.0,
libsmime3.so, libxcb.so.1, libxkbcommon.so.0
```

No se pudo validar en navegador:

- reserva pública;
- panel administrativo;
- identidad institucional;
- marca de agua/logo en pantalla;
- formularios, agenda y tablas;
- responsive real en escritorio/tablet/móvil.

### Validación alternativa realizada

- Build de producción.
- Render PNG con Canvas de Node para el ticket normal, demo y nombre de 120
  caracteres.
- Revisión estática de breakpoints 980/640/420, focus trap, contraste y tabla
  con scroll.
- La marca de agua y el logo en pantalla quedan pendientes de ver visualmente.

---

## 9. Docker

- Daemon Docker no disponible en este host.
- `docker compose config` se validó con un `.env` temporal en `/tmp`, sin tocar
  el proyecto. Resultado: imagen `agenda-consultorios:0.2.0`, puerto 8080,
  volumen `./data`, usuario 1000:1000, `no-new-privileges`, `restart:
  unless-stopped`, variables `TRUST_PROXY=loopback`, `APP_VERSION`,
  `GIT_COMMIT`.
- Dockerfile revisado estáticamente: build Node 22, `npm ci`, typecheck/build,
  `npm prune --omit=dev`, runtime `USER node`, healthcheck, volumen `/data`.
- No se ejecutó `docker compose up --build` ni se probó el healthcheck real, la
  migración sobre volumen existente ni los permisos de un volumen creado por
  root.

---

## 10. QA ejecutado

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npx vitest run` | **92 tests, 8 archivos, todos pasan** |
| `npm run build` | Pasa |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `bash -n install.sh update.sh` | OK |
| Lint | No hay configuración de ESLint/Prettier |

Comparación: 81 tests en la validación anterior → **92 tests** ahora (+11).

Tests nuevos relevantes:

- ticket 120 caracteres;
- límite de claves y limpieza del limitador;
- CSRF sin token, token incorrecto y token correcto;
- JPEG truncado, SOF corto y dimensiones inválidas.

Pruebas de seguridad heredadas que siguen pasando:

- 61 lecturas → 429;
- `X-Forwarded-For` no reinicia el límite;
- Host falso + `X-Forwarded-Host` → 400;
- lookup/cancelación con teléfono incorrecto → 404;
- CRUD inválido → 400/409;
- health con base cerrada → 503;
- headers de seguridad.

---

## 11. Archivos modificados en el hardening

- `src/ticket-image.ts`
- `src/ticket-image.test.ts`
- `server/auth.ts`
- `server/auth.test.ts`
- `server/app.ts`
- `server/app.test.ts`
- `server/branding.ts`
- `server/branding.test.ts` (nuevo)
- `src/api.ts`
- `README.md`
- `PROJECT_STATUS.md`
- `04_IMPLEMENTACION_SEGURIDAD.md`
- `07_RESULTADOS_QA.md`
- `09_HARDENING_PREPRODUCCION.md` (este informe)

No se modificó ningún archivo fuera de `projects/agenda`.

---

## 12. Riesgos y pendientes

| Riesgo | Nivel | Estado |
|---|---|---|
| Tag/release v0.2.0 no publicado | Medio | Documentado; no se crea por restricción |
| Sin validación visual real | Medio | Bloqueado por librerías del sistema |
| Sin build/run Docker real | Medio | Daemon no disponible |
| Rate limit solo en memoria | Bajo | Acotado; una instancia por establecimiento |
| Logout sin CSRF | Bajo | Cierre de sesión forzado, impacto bajo |
| Parser de imágenes solo lee dimensiones | Bajo | No decodifica toda la imagen; MIME/bytes válidos |
| Máquina de estados | Medio | Fuera de alcance de 0.2.1 |
| Instalación remota | Medio | Requiere publicar main/tag antes de clonar |

---

## 13. Conclusión

El hardening 0.2.1 corrige los hallazgos O2–O6 y deja O1/O7/O8 documentados. El
ticket resiste nombres de 120 caracteres, el limitador no crece sin control, las
mutaciones admin tienen CSRF explícito y el parser JPEG rechaza archivos
malformados. Los 92 tests, typecheck, build y audit pasan.

La aprobación es **con observaciones** por la falta de validación visual real y
de Docker, no por defectos detectados en el código. No se crearon tags, releases
ni despliegues.
