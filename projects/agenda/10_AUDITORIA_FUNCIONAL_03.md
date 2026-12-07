# 10 — Auditoría funcional integral (fase 0.3)

**Fecha:** 2026-12-07.
**Directorio:** `/home/developer02/projects/AI-Project-Factory/projects/agenda`.
**Raíz Git:** `/home/developer02/projects/AI-Project-Factory`.
**Base de la fase:** `4cd3d7d`.
**Commit funcional:** `576f582`.
**Resultado:** **OBSERVADO** (circuitos funcionales aprobados; quedan riesgos de privacidad de la búsqueda por teléfono y validaciones de navegador/Docker).

No se inició la máquina de estados. No se crearon tags ni releases. No se
desplegó. No se ejecutaron migraciones sobre bases reales.

---

## 1. Estado de partida

```text
pwd: /home/developer02/projects/AI-Project-Factory/projects/agenda
raíz Git: /home/developer02/projects/AI-Project-Factory
rama: main
commit funcional: 576f582
cambios en projects/agenda al cerrar: 0
cambios externos del monorepo: 99, intactos
```

Informes presentes: `01` a `09`. Este es el `10`.

---

## 2. CSRF en logout

### Revisión

El logout anterior no exigía token. El riesgo es un cierre de sesión forzado
(CSRF de logout), de impacto bajo. Se decidió corregirlo porque era acotado.

### Cambio

- `server/app.ts`: si hay sesión, `POST /api/auth/logout` exige
  `x-csrf-token` y compara con la cookie `agenda_csrf` y el token derivado de la
  sesión.
- Sin sesión, solo limpia cookies (logout idempotente).
- `src/api.ts` ya envía el header en métodos no GET; el panel sigue funcionando.

### Evidencia e2e

```text
logout sin CSRF  → 403
logout con CSRF  → 200
```

Test: `rejects logout without CSRF and accepts it with the token`.

---

## 3. Circuito público de turnos

### Flujo probado

1. Acceso a `/api/config` y catálogo público.
2. Especialidad → profesional → práctica.
3. Disponibilidad por fecha.
4. Selección de horario.
5. Registro de paciente y teléfono.
6. Creación del turno → `pendiente` + código.
7. Ticket PNG con la identidad institucional.
8. Consulta por código + últimos 4 dígitos.
9. Búsqueda por teléfono (nueva).
10. Cancelación con código + teléfono.
11. Liberación del horario.

### Casos positivos

| Caso | Evidencia |
|---|---|
| Reserva de horario libre | 201 + código de 10 caracteres |
| Consulta con código + últimos 4 | 200, nombre completo |
| Búsqueda por teléfono | lista de turnos próximos, nombre enmascarado, sin teléfono |
| Ticket PNG | render 1080×1350 con marca y sin “Datos ficticios” en real |
| Cancelación | 200 y el horario vuelve a disponibilidad |
| Dos reservas simultáneas | una 201 y la otra 409 |
| Lista de espera | 201 y aparece en el panel admin |

### Casos negativos y límites

| Caso | Resultado |
|---|---|
| Horario ocupado | 409 |
| Horario fuera de agenda | 409 |
| Fecha pasada | 409 |
| Paciente/teléfono vacíos | 409 |
| Código inexistente | 404 |
| Teléfono incorrecto en lookup/cancelación | 404 |
| Teléfono incompleto en búsqueda | 400 |
| 61 lecturas públicas | 429 |
| Código con 10 caracteres | válido |
| Cancelación con código correcto y teléfono incorrecto | 404 |

### Búsqueda por teléfono

Implementada en `POST /api/public/appointments/by-phone`:

- exige teléfono completo (mínimo 6 dígitos);
- solo devuelve turnos `pendiente`/`confirmada` con fecha >= hoy;
- devuelve como máximo 20 resultados;
- nombre enmascarado (`Ana P.`), sin teléfono;
- incluye el código para que el paciente pueda recuperar el turno;
- para ver datos completos sigue haciendo falta código + últimos 4 dígitos;
- rate limit de lectura.

E2E:

```text
by-phone → 1 resultado
code: TUR-8FGZ4QQBMB
name: Ana P.
phone: ""
lookup por código + 0101 → "Ana Pérez"
cancel → 200
```

**Riesgo:** el teléfono pasa a ser un factor de recuperación. Quien conozca el
teléfono puede obtener los códigos y, con los últimos 4 dígitos, los datos
completos. Se mitiga con rate limit, solo turnos próximos y datos enmascarados;
para producción se recomienda OTP o atención presencial. Queda documentado.

**Rendimiento:** la consulta trae hasta 500 turnos próximos y filtra por teléfono
normalizado en memoria. Para un consultorio es suficiente; con volumen alto
conviene una columna normalizada indexada o una tabla de teléfonos.

---

## 4. Circuito administrativo

### Probado por tests/API

| Área | Resultado |
|---|---|
| Login | 200, cookie de sesión + CSRF |
| Logout sin CSRF | 403 |
| Logout con CSRF | 200 |
| Cambio obligatorio de contraseña | bloquea admin hasta cambiarla; cambio 200 |
| Dashboard | 200, métricas y ocupación |
| Agenda diaria | listado por fecha/profesional |
| Turnos | listado, búsqueda por paciente/teléfono/código |
| Crear/editar turno | validaciones de solapamiento/agenda |
| Especialidades/profesionales/prácticas | CRUD validado |
| Horarios | 400/409 en datos inválidos o superpuestos |
| Lista de espera | alta pública y lectura admin |
| Auditoría | lectura admin; se registran cambios |
| Identidad | lectura/escritura admin con CSRF |
| Healthcheck | 200; 503 con base cerrada |

No se probó la UI real por falta de navegador; sí la API y los componentes por
build/typecheck.

---

## 5. Identidad institucional

Se validaron dos instalaciones independientes, no dos instituciones en la misma
base:

```text
A: Consultorios San Martín · #0e7490 / #a6532f · opacidad 10
B: Sanatorio del Norte    · #7c3aed / #b45309 · opacidad 18
```

Verificado:

- nombre, info, logo, marca de agua y opacidad persistentes;
- imágenes PNG/JPEG servidas con `image/png`;
- persistencia tras reiniciar el servidor;
- colores aplicados por variables CSS;
- ticket PNG con nombre/colores/logo;
- “Datos ficticios” solo en demo;
- JSCompany solo en el pie;
- versión/commit desde `VERSION`/`GIT_COMMIT`.

---

## 6. Interfaz

No hay navegador disponible en el host. Chromium de Playwright no puede
arrancar por bibliotecas del sistema faltantes (X11, glib, pango, nss, gbm,
cairo, etc.; detalle en `09_HARDENING_PREPRODUCCION.md`). No se instalaron
dependencias globales.

Validación alternativa:

- build de producción;
- render PNG del ticket con nombre de 120 caracteres e info de 300;
- revisión estática de breakpoints 980/640/420, focus trap, formularios, tablas
  con scroll y estados de error;
- no se pudo verificar visualmente reserva, panel, identidad, marca de agua,
  logo, agenda ni responsive real.

---

## 7. Docker y Debian 13

- Daemon Docker no disponible; no se instaló.
- `docker compose config` validado con `.env` temporal: imagen 0.2.0, puerto
  8080, volumen `./data`, usuario 1000:1000, `no-new-privileges`,
  `restart: unless-stopped`, variables `TRUST_PROXY=loopback`, `APP_VERSION`,
  `GIT_COMMIT`.
- Dockerfile revisado estáticamente: Node 22, `npm ci`, build, prune, `USER
  node`, healthcheck y volumen.
- Pendiente: `docker compose up --build`, healthcheck real, permisos de volumen
  creado por root y migración sobre volumen existente.

---

## 8. QA

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npx vitest run` | **98 tests, 8 archivos, todos pasan** |
| `npm run build` | Pasa |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `bash -n install.sh update.sh` | OK |
| Lint | No hay configuración |

Comparación con la línea base: **92 → 98 tests** (+6).

Tests nuevos de esta fase:

- logout sin/con CSRF;
- búsqueda por teléfono con resultados;
- búsqueda por teléfono desconocido → lista vacía;
- teléfono incompleto → 400;
- dos reservas simultáneas → 201/409;
- datos incompletos → 409;
- lista de espera pública + lectura admin.

---

## 9. Errores y observaciones

### OBS-1 — Búsqueda por teléfono y privacidad

- **Severidad:** MEDIA.
- **Ubicación:** `server/app.ts` (`/api/public/appointments/by-phone`) y
  `src/public/BookingPage.tsx`.
- **Evidencia:** devuelve códigos de turnos próximos a quien conozca el teléfono.
- **Recomendación:** para producción, OTP por SMS/WhatsApp, búsqueda solo en
  mostrador o requerir además nombre del paciente. Documentar el tradeoff.
- **Impacto:** un tercero con el teléfono puede recuperar códigos.

### OBS-2 — Filtrado de teléfono en memoria

- **Severidad:** BAJA.
- **Ubicación:** `server/app.ts` (`by-phone`).
- **Evidencia:** trae hasta 500 turnos próximos y filtra con `normalizePhone` en
  JS.
- **Recomendación:** si el volumen crece, agregar columna normalizada indexada o
  tabla de teléfonos en una migración futura.
- **Impacto:** latencia con miles de turnos próximos.

### OBS-3 — Sin validación visual real

- **Severidad:** MEDIA (entorno).
- **Evidencia:** faltan bibliotecas de Chromium; no hay screenshots.
- **Recomendación:** ejecutar Playwright en un host con dependencias o en el
  servidor de staging.
- **Impacto:** detalles de responsive/accesibilidad no detectados.

### OBS-4 — Sin Docker real

- **Severidad:** MEDIA (entorno).
- **Evidencia:** daemon no disponible; solo `compose config` estático.
- **Recomendación:** build/run en un host con Docker y probar healthcheck,
  volumen y migración.
- **Impacto:** no se validó el ciclo de contenedor.

### OBS-5 — Máquina de estados pendiente

- **Severidad:** MEDIA (fuera de alcance).
- **Evidencia:** el admin puede elegir cualquier estado; el servidor solo valida
  coherencia con la fecha.
- **Recomendación:** implementar transiciones en una fase posterior.
- **Impacto:** historial inconsistente por cambios accidentales.

### OBS-6 — Logout ahora exige CSRF

- **Severidad:** BAJA.
- **Evidencia:** un cliente API que envíe cookie sin `x-csrf-token` recibe 403.
- **Recomendación:** usar el frontend o enviar el header; si se perdió el token,
  borrar cookies.
- **Impacto:** logout fallido en integraciones antiguas.

---

## 10. Funcionalidades que requieren desarrollo

- Máquina de transiciones de estado y acciones guiadas.
- Búsqueda por teléfono con OTP o flujo de mostrador si se quiere mayor
  privacidad.
- Columna/tabla normalizada de teléfonos si crece el volumen.
- Validación visual/E2E en navegador.
- Validación real de Docker/Compose y migración sobre volumen existente.
- Auditoría de consultas públicas por teléfono, si se requiere trazabilidad.
- Roles (profesional/recepción) fuera del alcance actual.

---

## 11. Recomendaciones para la siguiente fase

1. Implementar la máquina de estados con acciones: Confirmar, En sala,
   Atendido, Ausente, Cancelar.
2. Decidir el nivel de privacidad de la búsqueda por teléfono (OTP, mostrador o
   mantener).
3. Montar un entorno de staging con navegador y Docker para cerrar OBS-3/OBS-4.
4. Agregar una prueba E2E de reserva + admin + identidad en navegador.
5. Evaluar índice normalizado de teléfono antes de un volumen alto.

---

## 12. Conclusión

Los circuitos públicos y administrativos funcionan a nivel API y están cubiertos
por 98 tests. La identidad institucional persiste por instalación y el ticket
usa los datos reales. La búsqueda por teléfono solicitada está operativa, con
datos mínimos y rate limit, pero introduce un tradeoff de privacidad que debe
decidirse antes de producción.

**Clasificación: OBSERVADO.** No hay errores funcionales bloqueantes detectados;
las observaciones son de privacidad, rendimiento y validación de entorno.
