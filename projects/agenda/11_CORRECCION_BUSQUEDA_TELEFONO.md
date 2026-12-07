# 11 — Corrección de búsqueda telefónica argentina

**Fecha:** 2026-12-07.
**Directorio:** `/home/developer02/projects/AI-Project-Factory/projects/agenda`.
**Raíz Git:** `/home/developer02/projects/AI-Project-Factory`.
**Base:** `1dfcc9b`.
**Estado:** corrección implementada y verificada. **Sin commit ni push**, a la espera de autorización.
**Resultado:** **APROBADO**.

No se crearon tags ni releases. No se desplegó. No se modificaron datos reales.
Los 99 cambios externos del monorepo permanecen intactos.

---

## 1. Problema

La búsqueda por teléfono comparaba dígitos crudos:

```text
almacenado: +543854067129 → 543854067129
ingresado:   3854067129   → 3854067129
```

No coincidían, aunque son el mismo número nacional.

---

## 2. Solución

Se creó una función centralizada en `src/shared/phone.ts`:

```text
digitsOnly(value)
normalizeArgentinePhone(value)
sameArgentinePhone(left, right)
```

Reglas de normalización **solo para comparación**:

1. Elimina espacios, guiones, paréntesis y símbolos.
2. Quita el prefijo internacional `00` si existe.
3. Si empieza con `54`, quita `54`.
4. Si después de `54` hay un `9` (marcador móvil), lo quita solo para comparar.
5. Si queda un `0` inicial (prefijo nacional), lo quita.
6. Compara los dígitos restantes de forma **exacta** y exige exactamente
   **10 dígitos nacionales**; no acepta fragmentos.
7. No agrega `9` ni modifica el teléfono almacenado.

El teléfono original en la base no se altera. La normalización se aplica al
valor ingresado y al almacenado únicamente al comparar.

### Integración

- `server/app.ts`:
  - `by-phone` usa `normalizeArgentinePhone` y `sameArgentinePhone`;
  - la consulta por código sigue usando `digitsOnly` para los últimos 4;
  - no se tocó el circuito de código + últimos 4.
- `src/shared/phone.ts`: nueva función compartida.
- `src/shared/phone.test.ts`: pruebas de normalización y comparación.
- `server/app.test.ts`: pruebas de integración HTTP.

---

## 3. Casos obligatorios

| Teléfono almacenado | Teléfono ingresado | Resultado | Evidencia |
|---|---|---|---|
| `+543854067129` | `3854067129` | Encuentra | test de integración |
| `+543854067129` | `+543854067129` | Encuentra | test de integración |
| `+54 385 406 7129` | `385-406-7129` | Encuentra | test unitario/integración |
| `+543854067129` | `3854067000` | No encuentra | test de integración |
| `+543854067129` | `4067129` | Rechaza (400) | test de integración |
| `+543854067129` | vacío | Rechaza (400) | test de integración |

También se cubren:

- `+54 9 385 406 7129` ↔ `3854067129` (marcador móvil, solo comparación);
- `0 385 406 7129` ↔ `+543854067129` (prefijo nacional);
- `0054 385 406 7129` ↔ `3854067129` (prefijo internacional `00`);
- números distintos y parciales → no coinciden;
- 9, 11 o 7 dígitos → 400 en la búsqueda pública;
- dos números distintos no colisionan (`...7129` vs `...7130`);
- sin teléfono → 400.

---

## 4. Seguridad y privacidad

Se mantiene:

- búsqueda limitada a turnos `pendiente`/`confirmada` con fecha >= hoy;
- máximo 20 resultados;
- nombre enmascarado (`Ana P.`);
- `patientPhone` vacío en la respuesta;
- rate limit de lectura existente;
- sin coincidencias parciales: se compara el número normalizado completo;
- consulta por código sin cambios.

**Riesgo residual:** el teléfono sigue siendo un factor de recuperación; quien
conozca el teléfono puede ver los códigos de turnos próximos. La corrección no
agrava ese riesgo, pero no lo elimina. Para producción se recomienda OTP o
atención presencial.

---

## 5. Pruebas y resultados

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npx vitest run` | **105 tests, 9 archivos, todos pasan** |
| `npm run build` | Pasa |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `bash -n install.sh update.sh` | OK |
| Lint | No hay configuración |

Comparación: **103 → 105 tests** (+2).

Tests nuevos:

- `src/shared/phone.test.ts` — 4 tests de normalización/comparación;
- `server/app.test.ts` — integración de los formatos argentinos y casos
  negativos/parciales.

---

## 6. Archivos modificados

- `src/shared/phone.ts` (nuevo)
- `src/shared/phone.test.ts` (nuevo)
- `server/app.ts`
- `server/app.test.ts`
- `server/verticals/consultorios.ts` (teléfonos demo completos)
- `README.md`
- `PROJECT_STATUS.md`
- `11_CORRECCION_BUSQUEDA_TELEFONO.md` (este informe)

No se modificó ningún archivo fuera de `projects/agenda`.

---

## 7. Estado de Git

```text
Rama: main
Commit base: 1dfcc9b
Cambios de esta corrección: sin commit
Cambios externos: 99, intactos
```

No se ejecutaron `git reset --hard`, `git clean`, `git checkout -f`, stash global,
tags, releases ni despliegues.

---

## 8. Limitaciones

- La normalización es específica para Argentina; no valida otros países.
- No se soportan extensiones internas (`int. 123`) ni múltiples teléfonos en un
  mismo campo.
- El `9` móvil se elimina solo para comparar; no se agrega ni se guarda.
- La búsqueda sigue filtrando en memoria sobre hasta 500 turnos próximos; con
  volumen alto conviene una columna normalizada indexada.
- No se validó la UI en navegador real (limitación de entorno ya documentada).
- No se validó Docker real (daemon no disponible).

---

## 9. Conclusión

La búsqueda telefónica ahora reconoce el mismo número argentino con o sin `+54`,
con o sin `9` móvil, con prefijo nacional `0` y con separadores, exige 10 dígitos
nacionales y no permite coincidencias parciales. No modifica el dato almacenado.
Los 105 tests, typecheck, build y audit pasan.

**APROBADO.** Sin commit ni push, pendiente de autorización para publicar.
