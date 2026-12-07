# 12 — Cierre de corrección de búsqueda telefónica

**Fecha:** 2026-12-07.
**Directorio:** `/home/developer02/projects/AI-Project-Factory/projects/agenda`.
**Raíz Git:** `/home/developer02/projects/AI-Project-Factory`.
**Rama:** `main`.
**Commit de corrección:** `23b6dcc`.
**Resultado:** **APROBADO**.

No se crearon tags ni releases. No se desplegó. No se reiniciaron servicios.
No se modificaron datos reales. Los 99 cambios externos del monorepo permanecen
intactos.

---

## 1. Diagnóstico original

La búsqueda por teléfono comparaba dígitos crudos. Un número almacenado como
`+543854067129` quedaba como `543854067129`, mientras que el paciente ingresaba
`3854067129`; no coincidían aunque fueran el mismo número nacional.

Además, el mínimo anterior de 6 dígitos permitía intentos con fragmentos. La
corrección exigió un número argentino completo.

---

## 2. Regla definitiva de normalización

En `src/shared/phone.ts`:

1. Se eliminan espacios, guiones, paréntesis y símbolos.
2. Se quita el prefijo internacional `00`.
3. Se quita el código de país `54`.
4. Se quita el marcador móvil `9` **solo si está después de `54`** y solo para
   comparar; nunca se agrega.
5. Se quita el prefijo nacional `0`.
6. Se exige exactamente **10 dígitos nacionales**.
7. La comparación es exacta; no hay coincidencias parciales.
8. El teléfono almacenado no se modifica.

Funciones:

```text
digitsOnly(value)
normalizeArgentinePhone(value)
isCompleteArgentinePhone(value)
sameArgentinePhone(left, right)
ARGENTINE_NATIONAL_LENGTH = 10
```

La búsqueda pública (`POST /api/public/appointments/by-phone`) devuelve 400 si
el resultado normalizado no tiene 10 dígitos.

---

## 3. Equivalencias y colisiones probadas

| Almacenado | Ingresado | Resultado |
|---|---|---|
| `+543854067129` | `3854067129` | Encuentra |
| `+543854067129` | `+543854067129` | Encuentra |
| `+54 385 406 7129` | `385-406-7129` | Encuentra |
| `+54 9 385 406 7129` | `3854067129` | Encuentra |
| `0 385 406 7129` | `+543854067129` | Encuentra |
| `0054 385 406 7129` | `3854067129` | Encuentra |
| `+543854067129` | `3854067000` | No encuentra |
| `+543854067129` | `4067129` | Rechaza (400) |
| `+543854067129` | `385406712` | Rechaza (400) |
| `+543854067129` | `38540671290` | Rechaza (400) |
| `+543854067129` | vacío | Rechaza (400) |

Colisiones:

- `+54 385 406 7129` vs `+54 385 406 7130` → no coinciden.
- `+54 11 1234 5678` vs `+54 9 11 1234 5679` → no coinciden.
- Dos números distintos no se reducen al mismo valor.

También se actualizaron los teléfonos del seed demo a formato completo
`+54 351 555 01xx`, para que la búsqueda funcione con los datos de ejemplo.

---

## 4. Privacidad y límites

Se mantiene:

- solo turnos `pendiente`/`confirmada` con fecha >= hoy;
- máximo 20 resultados;
- nombre enmascarado (`Paciente 0.`);
- `patientPhone` vacío en la respuesta;
- rate limit de lectura;
- sin coincidencias parciales;
- consulta por código + últimos 4 sin cambios.

El teléfono sigue siendo un factor de recuperación: quien lo conozca puede ver
los códigos de turnos próximos. La corrección no agrava ese riesgo, pero no lo
elimina. Para producción se recomienda OTP o atención presencial.

---

## 5. QA completo

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npx vitest run` | **105 tests, 9 archivos, todos pasan** |
| `npm run build` | Pasa |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `bash -n install.sh update.sh` | OK |
| Lint | No hay configuración |

Comparación: **103 → 105 tests** (+2). No se eliminaron ni debilitaron pruebas.

Prueba e2e adicional con seed demo:

```text
by-phone 3515550107        → 200, 1 turno
by-phone +54 351 555 0107  → 200, mismo turno
by-phone 3515550104        → 200, 0 (turno no próximo/confirmado)
by-phone 5550101           → 400 (fragmento)
```

---

## 6. Archivos incluidos en el commit `23b6dcc`

- `src/shared/phone.ts` (nuevo)
- `src/shared/phone.test.ts` (nuevo)
- `server/app.ts`
- `server/app.test.ts`
- `server/verticals/consultorios.ts`
- `README.md`
- `PROJECT_STATUS.md`
- `PROJECT_DECISIONS.md`
- `11_CORRECCION_BUSQUEDA_TELEFONO.md`

Ningún archivo fuera de `projects/agenda` fue incluido.

---

## 7. Publicación

```text
Commit de corrección: 23b6dcc
Mensaje: fix(agenda): validar normalizacion de telefonos argentinos
Monorepo main: 23b6dcc
Standalone agenda main (subtree): 7f18b2b
```

Repositorios:

- https://github.com/SantillanMJoseM/AI-Project-Factory
- https://github.com/SantillanMJoseM/agenda

No se usó `--force` ni `--force-with-lease`. La publicación del standalone fue
fast-forward desde `0c27f0e`.

El presente informe se publica en un commit de documentación posterior al
`23b6dcc`.

---

## 8. Estado del monorepo

```text
Cambios externos: 99, intactos
Cambios en projects/agenda después del commit: 0
Tags/releases: no creados
Despliegue: no realizado
```

---

## 9. Pendientes

- Turnos existentes con teléfonos de menos de 10 dígitos no se encuentran por
  búsqueda telefónica; la consulta por código sigue funcionando. No se migraron
  datos ni se modificaron teléfonos almacenados.
- Decidir si la búsqueda por teléfono requiere OTP o flujo de mostrador para
  producción.
- Si crece el volumen, agregar columna normalizada indexada o tabla de teléfonos.
- Validación visual en navegador y Docker real siguen pendientes por entorno.
- La máquina de estados no se inició (fuera de alcance).

---

## 10. Conclusión

La búsqueda telefónica argentina acepta `+54`, prefijo nacional `0`, marcador
móvil `9` y separadores; exige 10 dígitos nacionales; rechaza fragmentos y no
produce colisiones entre números distintos. Los 105 tests, typecheck, build y
audit pasan.

**APROBADO y publicado para revisión.**
