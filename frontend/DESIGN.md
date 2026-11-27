---
name: TRANS-P — Sistema Bus Terminal
description: Sistema de reservas y gestión de terminal de buses intermunicipales — Bento salvia/pizarra, islas flotantes glassmorphism y narrativa Clean Canvas -> UI Reveal.
colors:
  sage-canvas: "#CAD2C5"
  bento-light: "#FFFFFF"
  slate-deep: "#2F3E46"
  pine-surface: "#354F52"
  eucalyptus-primary: "#52796F"
  sage-accent: "#84A98C"
  alert-crimson: "#E11D48"
  alert-terracotta: "#D96B43"
typography:
  display:
    fontFamily: "Space Grotesk, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Space Grotesk, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Space Grotesk, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  data:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  sm: "12px"
  md: "16px"
  bento: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.eucalyptus-primary}"
    textColor: "{colors.bento-light}"
    rounded: "{rounded.sm}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.pine-surface}"
  bento-card-light:
    backgroundColor: "{colors.bento-light}"
    textColor: "{colors.slate-deep}"
    rounded: "{rounded.bento}"
    padding: "24px"
  bento-card-dark:
    backgroundColor: "{colors.pine-surface}"
    textColor: "{colors.sage-canvas}"
    rounded: "{rounded.bento}"
    padding: "24px"
  floating-pill-dark:
    backgroundColor: "{colors.pine-surface}"
    textColor: "{colors.sage-canvas}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  floating-pill-light:
    backgroundColor: "{colors.bento-light}"
    textColor: "{colors.slate-deep}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
---

# Design System: TRANS-P — Sistema Bus Terminal

## Overview

**Creative North Star: "La Terminal Fluida"**

Sistema de reservas y gestión de terminal de buses intermunicipales inspirado en Expreso Brasilia y validado contra las referencias visuales en `.impeccable/referencias/`. Articula una arquitectura modular **Bento** (`28px`) sobre navegación por **islas flotantes** con glassmorphism, diferenciando de forma estricta las superficies públicas expresivas de las cabinas privadas de operación.

- **Superficie Pública (`/` y `/buscar` — Persuade / Experience):** inicia con la regla **Clean Canvas -> UI Reveal** sobre la secuencia de 180 fotogramas del diorama (`frontend/public/frames/ezgif-frame-001.jpg` a `ezgif-frame-180.jpg`). Mientras el bus sale del túnel (`progress < 0.9`), la escena permanece 100% libre de barras o formularios; al llegar a la parada (`progress >= 0.9`), las islas flotantes, el titular `EXPLORA NUEVAS RUTAS` y el buscador Bento emergen con `opacity: 0, scale: 0.96` → `opacity: 1, scale: 1` usando `--ease-out`.
- **Superficie Privada (`/asientos`, `/compra`, `/pago`, `/confirmacion`, `/panel` — Operate):** animaciones mínimas y funcionales, escaneabilidad instantánea, cifras en `tabular-nums`, bloqueo de asientos en tiempo real y gráficos neutros encendidos únicamente sobre el dato crítico.

**Key Characteristics:**
- Paleta salvia y pizarra de alto contraste en modo claro (`#CAD2C5` / `#FFFFFF`) y modo oscuro (`#2F3E46` / `#354F52`).
- Navegación sin sidebar clásico: píldora superior centrada (`TRANS-P`) y dock vertical flotante izquierdo con ancla de tema radial.
- Cambio de tema claro/oscuro mediante expansión circular `clip-path` con View Transitions API desde el centro del botón luna/sol.
- Transiciones entre rutas con `<AnimatePresence mode="wait">` y profundidad (`scale: 0.96, opacity: 0`).

## Colors

Paleta orgánica salvia-pizarra diseñada para legibilidad prolongada tanto bajo iluminación de terminal como en reservas nocturnas.

### Primary
- **Eucalyptus Primary** (`#52796F`): botones principales, estado activo en islas flotantes y foco principal; su hover pasa a **Pine Surface** (`#354F52`) con borde sutil para conservar definición en tema oscuro.

### Secondary
- **Sage Accent** (`#84A98C`): acento secundario suave, estados informativos de apoyo, anillos de foco en modo oscuro y énfasis sutiles.

### Neutral
- **Sage Canvas** (`#CAD2C5`): lienzo base en tema claro y texto principal en tema oscuro.
- **Bento Light** (`#FFFFFF`): tarjetas Bento y superficies elevadas en tema claro.
- **Slate Deep** (`#2F3E46`): lienzo base en tema oscuro y texto principal en tema claro.
- **Pine Surface** (`#354F52`): tarjetas Bento en tema oscuro y texto/borde secundario en tema claro.

### Semantic & Critical Alerts
- **Alert Crimson** (`#E11D48`) y **Alert Terracotta** (`#D96B43`): alertas críticas, sillas ocupadas o bloqueos expirados, y dato crítico resaltado en medidores tipo velocímetro.

### Named Rules
- **The Critical Signal Rule.** En el panel operativo y medidores de flota, la escala base permanece neutra; solo el valor crítico o alerta activa enciende `#E11D48` o `#D96B43`.
- **The Radial Theme Rule.** El cambio de tema claro/oscuro se origina desde las coordenadas `(x, y)` exactas del botón luna/sol del dock usando `document.startViewTransition` y `clip-path: circle(...)`, degradando a cambio inmediato cuando `prefers-reduced-motion` está activo o no existe soporte nativo.

## Typography

**Display Font:** `Space Grotesk` (pesos `600` y `700`, preparada para efecto scramble/cifrado en titulares).
**Body Font:** `Inter` (pesos `400`, `500`, `600`).
**Data / Tariffs:** `Inter` con `font-variant-numeric: tabular-nums` (`font-feature-settings: "tnum"`).

**Character:** Combina la personalidad geométrica de `Space Grotesk` en titulares de ruta y cabeceras con la precisión editorial de `Inter` tabular en tarifas, horarios y métricas de flota.

### Hierarchy
- **Display** (`700`, `clamp(2.25rem, 5vw, 3.5rem)`, `line-height: 1.05`, `letter-spacing: -0.03em`): titulares del hero público.
- **Headline** (`600`, `1.75rem`, `line-height: 1.2`, `letter-spacing: -0.02em`): títulos de página y cabeceras Bento.
- **Title** (`600`, `1.125rem`, `line-height: 1.3`): encabezados de tarjeta.
- **Body** (`400`, `0.9375rem`, `line-height: 1.55`, máximo `65–75ch`): copias descriptivas y formularios.
- **Data** (`500`, `0.875rem`, `tabular-nums`): precios, horas de salida, placas, sillas y contadores.

### Named Rules
- **The Stable Digits Rule.** Toda cifra dinámica (tarifas, horarios, sillas libres, temporizadores de bloqueo WS y KPIs) aplica `tabular-nums` para evitar saltos horizontales.

## Layout

Arquitectura espacial basada en **islas flotantes** y grilla **Bento** sin sidebar fijo:

- **Isla Superior (`TopPillNav`):** píldora centrada fija arriba (`top-4`, `rounded-full`) con glassmorphism (`backdrop-filter: blur(18px)`), marca `TRANS-P`, enlaces de navegación y acceso `Acceder`.
- **Dock Flotante Izquierdo (`LeftDock`):** píldora vertical fija a la izquierda en escritorio (`left-5`, `top-1/2`, `rounded-full`) con accesos rápidos e interruptor radial de tema luna/sol; en móvil colapsa en barra flotante inferior centrada.
- **Clean Canvas -> UI Reveal:** en `/`, ambas islas y el buscador Bento integrado permanecen ocultos durante el recorrido inicial del diorama y aparecen al alcanzar `progress >= 0.9` (o inmediatamente si `prefers-reduced-motion: reduce` está activo).
- **Transición de Páginas:** `<AnimatePresence mode="wait">` con vista saliente hacia el fondo (`scale: 0.96, opacity: 0`, `180ms`) y vista entrante (`scale: 0.98 -> 1, opacity: 0 -> 1`, `240ms`, `--ease-out`).

## Elevation & Depth

Sistema de **contraste tonal + sombras suaves ambientales + glassmorphism de islas**, gobernado por curvas de precisión (Emil-design-eng):

- **Sombras Bento:** `0 14px 34px -14px rgba(47, 62, 70, 0.16)` en claro y `0 18px 40px -16px rgba(10, 18, 22, 0.52)` en oscuro.
- **Sombras de Islas:** `0 18px 42px -12px rgba(47, 62, 70, 0.22)` en claro y `0 20px 48px -12px rgba(10, 18, 22, 0.64)` en oscuro.
- **Curvas de movimiento:** `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` para entradas/salidas y `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` para transiciones en pantalla.
- **Presión táctil:** `:active { transform: scale(0.97) }` en `100–160ms`; hover protegido con `@media (hover: hover) and (pointer: fine)`.

### Named Rules
- **The No-Scale-Zero Rule.** Toda entrada escalada parte de `scale(0.95)` o `scale(0.96)` con `opacity: 0`; nunca desde `scale(0)`.
- **The Quiet Cockpit Rule.** El flujo privado (`/asientos`, `/compra`, `/pago`, `/panel`) excluye animaciones decorativas y rebotes.

## Shapes

- **Tarjetas Bento:** `rounded-[28px]` (`28px`).
- **Islas de Navegación:** `rounded-full` (`9999px`).
- **Controles internos (botones, inputs, sillas):** `12px–16px` concéntricos con su tarjeta contenedora.
- **Contenedor Diorama Lusion:** recorte orgánico/redondeado (`28px`) que se expande a pantalla completa según progreso de scroll.

## Components

- **Primary Button:** fondo `#52796F`, texto `#FFFFFF`, borde sutil `#84A98C` al `30%`, hover `#354F52`, presión `scale(0.97)` en `150ms` con `--ease-out`.
- **Bento Card:** `rounded-[28px]`, borde translúcido de tema, fondo `#FFFFFF` (claro) o `#354F52` (oscuro) y sombra ambiental suave.
- **Top Pill Island (`TRANS-P`):** píldora flotante glassmorphism con enlaces de ruta y estado activo en `#52796F`.
- **Left Floating Dock:** dock vertical glassmorphism con accesos rápidos y botón luna/sol anclado a la transición radial del tema.

## Do's and Don'ts

### Do:
- **Do** mantener el lienzo 100% limpio mientras el bus recorre el túnel (`progress < 0.9`) y revelar las islas + buscador solo al final de la secuencia.
- **Do** usar `rounded-[28px]` en tarjetas Bento y `tabular-nums` en toda cifra dinámica.
- **Do** respetar `prefers-reduced-motion: reduce` mostrando el fotograma final (`ezgif-frame-180.jpg`) y desactivando desplazamientos y expansión radial.
- **Do** especificar propiedades concretas en `transition` (`transform`, `opacity`, `background-color`, `border-color`).
- **Do** garantizar acceso por teclado (incluyendo botón oculto enfocable para saltar la intro del diorama).

### Don't:
- **Don't** renderizar sidebars tradicionales fijos ni mostrar islas/formularios encima del bus durante los primeros fotogramas del túnel.
- **Don't** usar `transition: all`, `ease-in` en controles de UI ni animaciones desde `scale(0)`.
- **Don't** encender colores de alerta (`#E11D48`, `#D96B43`) en elementos decorativos; reservarlos para alertas críticas y sillas ocupadas.
- **Don't** modificar archivos de `backend/` ni contratos API mientras se desarrolla el frontend.
