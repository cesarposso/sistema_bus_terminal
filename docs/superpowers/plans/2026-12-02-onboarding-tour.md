# Onboarding Tour por Pantalla Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar un tutorial interactivo tipo onboarding tour (spotlight nativo + efecto "Star Platinum: tiempo detenido" al iniciar) en las 7 pantallas principales de la app, con botón siempre visible de "Saltar tutorial", persistencia local y botón flotante para reabrirlo.

**Architecture:** Módulo desacoplado en `frontend/src/features/onboarding/` compuesto por tipos/pasos declarativos (`tour.types.ts`, `tour.steps.ts`), un store Zustand persistido en `localStorage` (`onboarding.store.ts`), una capa visual en portal con efecto de detención del tiempo + recorte SVG + tarjeta flotante accesible (`TimeStopEffect.tsx`, `OnboardingOverlay.tsx`) y un controlador global montado en `Layout.tsx` (`OnboardingController.tsx`). Las 7 pantallas reciben únicamente atributos `data-tour` no invasivos (y una señal de fin de intro en `Buscar.tsx`).

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, Tailwind CSS v4, `motion/react` v14, `zustand` v5, `lucide-react`, `react-router-dom` v7.

**Spec:** `docs/superpowers/specs/2026-12-02-onboarding-tour-design.md`

## Global Constraints

- No modificar nada dentro de `backend/` ni hacer commits automáticos (restricción de `PRODUCT.md`).
- Sin nuevas dependencias npm (usar únicamente las ya instaladas en `frontend/package.json`).
- Respetar tema claro y oscuro (`:root` / `.dark`), contraste WCAG AA, navegación por teclado (`Escape`, `ArrowLeft`, `ArrowRight`) y `prefers-reduced-motion: reduce`.
- En `/` nunca aparecer antes de que termine el preloader y el diorama del bus saliendo del túnel (`preloaderDone && (introComplete || prefersReducedMotion)` + asentamiento del buscador).
- El botón de salida siempre dice textualmente `"Saltar tutorial"`.
- Lenguaje de todos los pasos en español sencillo y cotidiano (3 pasos por pantalla).

## Review Focus

- `localStorage` bloqueado o con JSON corrupto en navegadores restringidos: la lectura/escritura debe envolverse en `try/catch` y degradar sin lanzar excepciones.
- Elementos objetivo ocultos o desmontados según breakpoint (ej. panel derecho de `/confirmacion` en móvil o `LeftDock` móvil vs escritorio): el posicionador debe elegir el nodo visible (`width > 0 && height > 0`) entre los matches de `querySelectorAll` y, si ninguno es visible, mostrar la tarjeta centrada sin recorte roto.
- Cambio de ruta mientras el tour o la onda de Star Platinum está activa: el controlador debe cerrar inmediatamente el tour previo y cancelar timers pendientes para evitar spotlights huérfanos.
- Transición de entrada en `/` (scroll-in del bus) y en `/buscar` (cortina del bus 950 ms): nunca disparar el tour ni el efecto de detención del tiempo antes de que esas animaciones terminen.
- `prefers-reduced-motion: reduce`: debe suprimir la onda cromática/inversión y el desplazamiento animado, mostrando el spotlight de forma directa.

---

### Task 1: Tipos, pasos de las 7 pantallas y store de persistencia

**Files:**
- Create: `frontend/src/features/onboarding/tour.types.ts`
- Create: `frontend/src/features/onboarding/tour.steps.ts`
- Create: `frontend/src/features/onboarding/onboarding.store.ts`

**Interfaces:**
- Produces:
  - `TourRouteId = '/' | '/buscar' | '/asientos' | '/compra' | '/pago' | '/confirmacion' | '/panel'`
  - `TourStep`: `{ id: string; selector: string; title: string; description: string; placement?: 'auto' | 'top' | 'bottom' }`
  - `RouteTourConfig`: `{ route: TourRouteId; routeTitle: string; steps: readonly TourStep[] }`
  - `TOUR_CONFIGS: Record<TourRouteId, RouteTourConfig>`
  - `isTourRoute(pathname: string): pathname is TourRouteId`
  - `useOnboardingStore`: Zustand hook con estado `completedRoutes`, `skippedAll`, `activeRoute`, `stepIndex`, `timeStopSeq`, `resumeSeq`, `buscarIntroReady` y acciones `startTour(route, options?)`, `nextStep()`, `prevStep()`, `finishTour()`, `skipTour()`, `closeWithoutSaving()`, `setBuscarIntroReady(ready)`, `resetTours()`.

- [ ] **Step 1: Crear `tour.types.ts`**
  Definir `TourRouteId`, `TourStep` y `RouteTourConfig` con tipos estrictos y exportados.

- [ ] **Step 2: Crear `tour.steps.ts`**
  Definir `TOUR_CONFIGS` para las 7 rutas (`/`, `/buscar`, `/asientos`, `/compra`, `/pago`, `/confirmacion`, `/panel`), con 3 pasos claros y breves por vista usando los selectores `[data-tour="..."]` acordados en el spec, más el helper `isTourRoute(pathname: string): pathname is TourRouteId`.

- [ ] **Step 3: Crear `onboarding.store.ts`**
  Implementar el store Zustand con persistencia segura (`try/catch`) bajo la clave `transp-onboarding-v1`:
  - `startTour(route)`: activa `activeRoute = route`, `stepIndex = 0`, incrementa `timeStopSeq` para disparar la animación de detención del tiempo.
  - `nextStep()`: avanza `stepIndex` o llama `finishTour()` si está en el último paso.
  - `prevStep()`: retrocede hasta mínimo 0.
  - `finishTour()`: marca `completedRoutes[activeRoute] = true`, persiste, limpia `activeRoute`, incrementa `resumeSeq`.
  - `skipTour()`: marca `skippedAll = true` y `completedRoutes[activeRoute] = true`, persiste, limpia `activeRoute`, incrementa `resumeSeq`.
  - `closeWithoutSaving()`: cierra el tour al cambiar de ruta sin marcar completado ni saltado.
  - `setBuscarIntroReady(ready: boolean)`: actualiza si `/buscar` ya terminó su animación inicial del bus.

- [ ] **Step 4: Verificar compilación de tipos**
  Run: `npm --prefix frontend run build`
  Expected: PASS sin errores de TypeScript.

---

### Task 2: Efecto visual "Star Platinum: tiempo detenido" y Overlay del Spotlight

**Files:**
- Create: `frontend/src/features/onboarding/TimeStopEffect.tsx`
- Create: `frontend/src/features/onboarding/OnboardingOverlay.tsx`

**Interfaces:**
- Consumes: `TOUR_CONFIGS`, `TourStep`, `useOnboardingStore` de Task 1.
- Produces:
  - `TimeStopEffect({ triggerSeq, resumeSeq }: { triggerSeq: number; resumeSeq: number })`
  - `OnboardingOverlay()`

- [ ] **Step 1: Crear `TimeStopEffect.tsx`**
  Renderizar vía `createPortal(..., document.body)` con `z-[90]` y `pointer-events-none`:
  - Al cambiar `triggerSeq` (> 0) y si `!shouldReduceMotion`:
    - Onda radial expansiva (`clip-path: circle(0% at 50% 50%)` → `circle(155% at 50% 50%)`, ~640 ms) con `backdrop-filter: invert(0.92) hue-rotate(195deg) saturate(1.75) contrast(1.15)` que se disipa suavemente al final.
    - Dos anillos energéticos Star Platinum (violeta `#8B5CF6`, cian `#38BDF8` y halo dorado `#E2CFAF`) expandiéndose desde el centro.
    - Destello radial breve en el pico del impacto (~180 ms) con opacidad controlada para no saturar.
  - Al cambiar `resumeSeq` (> 0) y si `!shouldReduceMotion`:
    - Onda inversa rápida (~260 ms, `circle(135% at 50% 50%)` → `circle(0% at 50% 50%)`) con anillo suave dorado/violeta indicando que el tiempo vuelve a correr.
  - Si `shouldReduceMotion` es `true`, no renderiza ningún destello ni onda.

- [ ] **Step 2: Crear `OnboardingOverlay.tsx`**
  Renderizar vía `createPortal(..., document.body)` con `z-[80]` cuando `activeRoute !== null`:
  - Helper `findVisibleTarget(selector: string): HTMLElement | null`: recorre `document.querySelectorAll<HTMLElement>(selector)` y devuelve el primero con `rect.width > 0 && rect.height > 0` (maneja `LeftDock` desktop vs móvil con el mismo `data-tour="nav-dock"`).
  - Si encuentra target, lo centra con `scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth', block: 'center' })` si está fuera de zona cómoda y actualiza `targetRect` en `scroll`, `resize` y `ResizeObserver`.
  - Si no hay target visible en ese breakpoint, deja `targetRect = null` y muestra la tarjeta centrada limpiamente sin hueco roto.
  - Fondo "tiempo congelado":
    - Capa exterior al recorte con `backdrop-filter: saturate(0.28)` + máscara SVG `<mask>` con un rectángulo redondeado recortado sobre `targetRect` (padding 10 px, radio 20 px) y veladura oscura (`rgba(15, 23, 28, 0.62)`).
    - Borde resaltado alrededor del recorte con brillo sutil en la paleta salvia/dorado (`#84A98C` / `#E2CFAF`).
    - Bloqueo suave de clics externos sobre el fondo (sin bloquear scroll programático).
  - Tarjeta flotante accesible (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`):
    - Posicionamiento inteligente: en escritorio debajo o encima del target (clamped dentro del viewport con margen 16 px); en móvil (`< 640px`) fijada al borde inferior o superior opuesto al elemento resaltado.
    - Encabezado con badge de progreso (`Paso {stepIndex + 1} de {steps.length}`), nombre de la vista y botón siempre visible **"Saltar tutorial"**.
    - Cuerpo con título grande (`font-display text-lg font-semibold`), descripción clara (`text-sm leading-relaxed`) e indicadores visuales de puntos.
    - Pie con botones de buen tamaño táctil (`min-h-10`): **"Anterior"** (cuando `stepIndex > 0`) y **"Siguiente"** / **"Entendido"** (en el último paso).
  - Atajos de teclado: `Escape` ejecuta `skipTour()`, `ArrowRight` ejecuta `nextStep()`, `ArrowLeft` ejecuta `prevStep()`.

- [ ] **Step 3: Verificar compilación de tipos**
  Run: `npm --prefix frontend run build`
  Expected: PASS sin errores.

---

### Task 3: Controlador global, botón flotante de ayuda y conexión en `Layout.tsx`

**Files:**
- Create: `frontend/src/features/onboarding/OnboardingController.tsx`
- Modify: `frontend/src/components/shared/Layout.tsx`

**Interfaces:**
- Consumes: `isTourRoute`, `useOnboardingStore` (Task 1), `TimeStopEffect`, `OnboardingOverlay` (Task 2), `useUiStore`.
- Produces: `OnboardingController({ showIslands }: { showIslands: boolean })`.

- [ ] **Step 1: Crear `OnboardingController.tsx`**
  - Escuchar `location.pathname`, `showIslands` y `buscarIntroReady`.
  - Al cambiar `location.pathname`: si había un tour abierto de otra ruta, llamar `closeWithoutSaving()`.
  - Determinar si la ruta actual está lista:
    - Si `!isTourRoute(pathname)` -> no disparar.
    - Si `pathname === '/'` -> requiere `showIslands` (es decir, preloader listo + diorama del bus saliendo del túnel terminado o `reduced-motion`), con espera de ~550 ms para que termine de revelarse el buscador.
    - Si `pathname === '/buscar'` -> requiere `showIslands && buscarIntroReady`, con espera de ~400 ms tras terminar la cortina del bus.
    - En las demás rutas -> requiere `showIslands`, con espera de ~620 ms para que termine la cortina de transición entre rutas de `Layout.tsx`.
  - Si la ruta está lista y `!skippedAll && !completedRoutes[route]` y `activeRoute === null`, llamar `startTour(route)`.
  - Renderizar `<TimeStopEffect triggerSeq={timeStopSeq} resumeSeq={resumeSeq} />` y `<OnboardingOverlay />`.
  - Renderizar el botón flotante **"Tutorial"** (`fixed right-4 bottom-24 z-40 md:right-6 md:bottom-6`) con ícono `CircleHelp` cuando `showIslands && isTourRoute(pathname) && activeRoute === null`, estilo `glass-island`, contraste alto en ambos temas y `onClick={() => startTour(route)}`.

- [ ] **Step 2: Montar `OnboardingController` en `Layout.tsx`**
  Importar `OnboardingController` en `frontend/src/components/shared/Layout.tsx` y renderizar `<OnboardingController showIslands={showIslands} />` dentro del contenedor principal junto a `TopPillNav` y `LeftDock`.

- [ ] **Step 3: Verificar compilación de tipos**
  Run: `npm --prefix frontend run build`
  Expected: PASS sin errores.

---

### Task 4: Anclas `data-tour` en las 7 pantallas y señal de intro en `/buscar`

**Files:**
- Modify: `frontend/src/features/hero-scroll/ScrollFrames.tsx` (`data-tour="home-search"`)
- Modify: `frontend/src/components/shared/TopPillNav.tsx` (`data-tour="nav-top"`)
- Modify: `frontend/src/components/shared/LeftDock.tsx` (`data-tour="nav-dock"` en escritorio y móvil)
- Modify: `frontend/src/pages/Buscar.tsx` (`data-tour="buscar-form"`, `"buscar-filtros"`, `"buscar-resultados"` + `setBuscarIntroReady`)
- Modify: `frontend/src/features/booking/SeatSelectionPage.tsx` (`data-tour="asientos-mapa"`, `"asientos-resumen"`, `"asientos-continuar"`)
- Modify: `frontend/src/pages/Compra.tsx` (`data-tour="compra-pasajeros"`, `"compra-contacto"`, `"compra-resumen"`)
- Modify: `frontend/src/pages/Pago.tsx` (`data-tour="pago-temporizador"`, `"pago-metodos"`, `"pago-detalles"`)
- Modify: `frontend/src/pages/Confirmacion.tsx` (`data-tour="tiquetes-filtros"`, `"tiquetes-lista"`, `"tiquetes-detalle"`)
- Modify: `frontend/src/pages/Panel.tsx` (`data-tour="panel-metricas"`, `"panel-salidas"`, `"panel-alertas"`)

**Interfaces:**
- Consumes: selectores exactos de `TOUR_CONFIGS` en `tour.steps.ts` y `setBuscarIntroReady` de `onboarding.store.ts`.

- [ ] **Step 1: Agregar anclas de inicio y navegación (`ScrollFrames.tsx`, `TopPillNav.tsx`, `LeftDock.tsx`)**
  - `ScrollFrames.tsx`: `data-tour="home-search"` en la `BentoCard` del buscador del hero.
  - `TopPillNav.tsx`: `data-tour="nav-top"` en el `<nav>`.
  - `LeftDock.tsx`: `data-tour="nav-dock"` en ambos `<motion.aside>` (escritorio y móvil; `findVisibleTarget` elegirá el visible).

- [ ] **Step 2: Agregar anclas y señal de fin de intro en `Buscar.tsx`**
  - Llamar `useOnboardingStore((s) => s.setBuscarIntroReady)` en un `useEffect` ligado a `showBlocks && !busVisible` (y limpiar al desmontar).
  - Agregar `data-tour="buscar-form"` al `BentoCard` del formulario, `data-tour="buscar-filtros"` al `BentoCard` de filtros y `data-tour="buscar-resultados"` al contenedor de resultados (tanto la lista de viajes como el estado vacío para que siempre haya un bloque visible).

- [ ] **Step 3: Agregar anclas en `SeatSelectionPage.tsx`, `Compra.tsx`, `Pago.tsx`, `Confirmacion.tsx` y `Panel.tsx`**
  - `SeatSelectionPage.tsx`: `data-tour="asientos-mapa"` (tarjeta del mapa), `data-tour="asientos-resumen"` (tarjeta resumen), `data-tour="asientos-continuar"` (botón continuar).
  - `Compra.tsx`: `data-tour="compra-pasajeros"` (bloque de pasajeros), `data-tour="compra-contacto"` (tarjeta de contacto), `data-tour="compra-resumen"` (tarjeta resumen lateral).
  - `Pago.tsx`: `data-tour="pago-temporizador"` (pill de temporizador), `data-tour="pago-metodos"` (tarjeta selector de método), `data-tour="pago-detalles"` (tarjeta de detalles/formulario).
  - `Confirmacion.tsx`: `data-tour="tiquetes-filtros"` (barra de búsqueda/filtros), `data-tour="tiquetes-lista"` (lista de tiquetes), `data-tour="tiquetes-detalle"` (panel de detalle del pase).
  - `Panel.tsx`: `data-tour="panel-metricas"` (grid de 3 velocímetros), `data-tour="panel-salidas"` (tarjeta estado de salidas), `data-tour="panel-alertas"` (tarjeta bloqueos y alertas).

- [ ] **Step 4: Verificar lint y build de producción**
  Run: `npm --prefix frontend run lint` y `npm --prefix frontend run build`
  Expected: 0 errores de ESLint, TypeScript y Vite build.

---

### Task 5: Verificación real en navegador (escritorio, móvil, temas y flujo completo)

**Files:**
- No modifica código salvo correcciones detectadas durante la prueba.

- [ ] **Step 1: Verificar en navegador real**
  Levantar el servidor de desarrollo Vite y comprobar:
  1. En `/`: durante el diorama del bus NO aparece ningún tutorial ni botón flotante; al completar el scroll-in (o pulsar "Saltar intro") y aparecer el buscador, se dispara la onda de Star Platinum y se abre el paso 1 con el botón **"Saltar tutorial"**.
  2. Recorrer los 3 pasos en `/` con "Siguiente" y "Entendido", confirmar el efecto de reanudación y que al recargar `/` no vuelve a abrirse solo.
  3. Navegar a `/buscar`, confirmar que espera al bus de entrada y abre el tutorial de 3 pasos; probar **"Saltar tutorial"** y confirmar que en `/asientos` ya no se abre solo, pero el botón flotante **"Tutorial"** permite abrirlo a demanda.
  4. Revisar visualmente los 3 pasos en `/asientos`, `/compra`, `/pago`, `/confirmacion` y `/panel`, tanto en tema oscuro como claro y en ancho móvil.
  5. Confirmar consola libre de errores y `npm --prefix frontend run build` + `lint` en verde.
