# 06 — Sistema de diseño

**Fecha:** 2026-12-07.
**Alcance:** sitio público, panel administrador, ticket en pantalla y PNG.

---

## 1. Evaluación de bibliotecas

| Alternativa | Evaluación | Decisión |
|---|---|---|
| shadcn/ui | Excelente, pero requiere Tailwind + Radix y reescribir todos los módulos | No se adopta en esta fase |
| Material UI | Completa, pero impone su lenguaje visual y aumenta el bundle | No |
| Ant Design | Orientada a dashboards empresariales; difícil de institucionalizar | No |
| Mantine | Muy completa; requeriría migrar componentes existentes | No |
| HeroUI / Chakra | Similar: reescritura y nueva capa de estilo | No |
| Radix / Base UI | Buenos primitivos accesibles, pero no aportan el sistema visual | No |
| Magic UI / Aceternity | Efectos decorativos; no resuelven formularios ni tablas | No |
| Tremor | Útil para dashboards, pero el dashboard actual es simple | No |
| **Lucide React** | Iconografía consistente, liviana y accesible | **Sí** |

### Justificación

El proyecto ya tiene un sistema propio de tokens, componentes y estilos. Migrar
a shadcn/MUI/Radix obligaría a introducir Tailwind o reescribir todas las
pantallas, justo lo que la consigna pide evitar (“no convertir en una
refactorización general”). Se mantiene el sistema propio y se agrega **Lucide
React** como única dependencia nueva, porque los íconos son consistentes y
reemplazan glifos sueltos.

---

## 2. Tokens

Definidos en `:root` de `src/styles.css`:

### Color

| Token | Uso | Valor base |
|---|---|---|
| `--bg` | Fondo general | `#f5f7fa` |
| `--surface` | Tarjetas, tablas, header | `#ffffff` |
| `--surface-soft` | Filas, campos suaves | `#f2f6fa` |
| `--ink` | Texto principal | `#17212b` |
| `--muted` | Texto secundario | `#5b6776` |
| `--line` | Bordes | `#dde5ee` |
| `--brand` | Color principal institucional | `#0e7490` |
| `--brand-dark` | Variante oscura derivada | calculada |
| `--brand-soft` | Fondo suave derivado | calculada |
| `--brand-contrast` | Texto sobre el color principal | `#ffffff` |
| `--accent` | Color secundario institucional | `#2563eb` |
| `--accent-soft` | Fondo suave del secundario | calculada |
| `--danger` | Errores | `#b42318` |
| `--warning` | Pendiente | `#9a5b12` |
| `--success` | Atendido | `#1f7a4d` |

Los colores institucionales pisan `--brand`, `--brand-dark`, `--brand-soft`,
`--accent`, `--accent-soft` y `--brand-contrast` en runtime.

### Tipografía

- Familia: system UI (`system-ui`, `-apple-system`, `Segoe UI`, `Roboto`, etc.).
- `h1`: `clamp(2.1rem, 4.2vw, 3rem)`, tracking negativo.
- `h2`: `1.35rem`; `h3`: `1.05rem`.
- Texto base: 16 px, línea 1.55.
- Texto secundario: `.muted`, `.small` (0.85 rem).
- No se cargan fuentes externas: menos latencia y menos dependencias.

### Espaciado

Se usan incrementos de 0.25 rem a través de `gap`, `padding` y `margin`
existentes. Los componentes nuevos (identidad, hero, tarjetas) usan
`clamp()` para adaptarse sin saltos bruscos.

### Radios

| Token | Uso |
|---|---|
| `--radius-sm` | Inputs, botones, avisos |
| `--radius` | Tarjetas, modales, tablas |
| `--radius-lg` | Hero card, contenedores destacados |

### Sombras

- `--shadow-sm`: elevación discreta de tarjetas y botones.
- `--shadow`: hero card y modales.
- No se usan sombras fuertes ni gradientes de fondo en formularios.

---

## 3. Componentes

### Botones

- `.button`: 44 px mínimo, radio 12, foco visible.
- `.primary`: color institucional + `--brand-contrast`.
- `.ghost`: sin fondo, para acciones secundarias.
- `.danger`: rojo suave para cancelar/eliminar.
- `.small`: acciones de tabla.
- Todos con texto; los íconos de Lucide son decorativos (`aria-hidden`).

### Campos

- Etiqueta visible, no placeholder-only.
- Inputs de 44 px, radio 10, borde `--line`.
- Foco con borde institucional y halo `--brand-soft`.
- `textarea` con altura mínima; `input[type=range]` con `accent-color`.

### Tarjetas

- `.card`: superficie blanca, borde, radio 16, sombra suave.
- `.hero-card`: borde superior con color secundario.
- `.identity-preview`: previsualización con variables locales
  `--preview-brand`, `--preview-accent`, `--preview-opacity`.

### Tablas

- `.table-card` con scroll horizontal en móvil.
- Encabezados en mayúsculas, fondo suave, `white-space: nowrap`.
- Hover de fila con `--surface-soft`.
- Acciones con botones pequeños y texto.

### Badges

- Estados con color + texto, no solo color.
- Contraste verificado para los seis estados.

### Modal

- `role="dialog"`, `aria-modal`, `aria-label`.
- Foco inicial en el diálogo, trampa de Tab, Escape, restauración de foco.
- Bloqueo de scroll solo en modo full-screen.

### Navegación

- Header público: marca institucional, enlaces con íconos, sticky.
- Sidebar admin: marca, tabs con íconos, estado activo con barra institucional.
- Footer: información institucional + firma JSCompany discreta.

---

## 4. Accesibilidad

- Contraste de texto principal y secundario ≥ 4.5:1.
- Colores institucionales validados contra blanco (≥ 4.5:1).
- Foco visible en todos los controles.
- Modal con trampa y restauración de foco.
- Etiquetas asociadas a inputs; `aria-live` en errores y slots.
- Botones de al menos 44 px; acciones de tabla de 36 px con texto.
- `prefers-reduced-motion` desactiva transiciones.
- La marca de agua es decorativa (`alt=""`, `aria-hidden`) y no captura eventos.
- El ticket PNG no es la única fuente de información: la pantalla tiene el mismo
  contenido en HTML accesible.

---

## 5. Responsive

| Breakpoint | Cambios |
|---|---|
| ≤ 980 px | Hero, layout y grid a una columna; sidebar admin arriba; tabs en fila; preview de identidad deja de ser sticky |
| ≤ 640 px | Formularios a una columna; botones principales full width; slots en grilla; footer en columna; ticket compacto |
| ≤ 420 px | Se oculta la bajada de la marca; logo más chico |

Las tablas tienen scroll horizontal; no se recortan.

---

## 6. Reglas para futuros módulos

1. Usar los tokens de `:root`; no introducir colores hex sueltos salvo datos de
   categoría.
2. Usar `BrandLogo`, `DevSignature`, `StatusBadge`, `Modal`, `Field`,
   `ErrorBox` y `Loading` antes de crear variantes.
3. Los colores institucionales se aplican por variables; no hardcodear
   `#0e7490` en componentes nuevos.
4. Toda acción destructiva pide confirmación y muestra error de API.
5. Todo formulario usa etiqueta visible y mensaje de error.
6. Toda tabla nueva debe funcionar en 360 px.
7. No mezclar otra biblioteca de componentes sin una decisión registrada.

---

## 7. Pendientes

- Verificación visual en navegador real (sin bibliotecas de Chromium en este
  host).
- Revisión de contraste de los badges con los colores institucionales
  personalizados (hoy usan colores fijos).
- Evaluar una fuente variable autoalojada si se quiere una identidad tipográfica
  más marcada.
- El ticket PNG no incluye un logo si la imagen no carga; el texto sigue siendo
  válido.
