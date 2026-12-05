# Diseño: Tutorial de onboarding paso a paso por pantalla

Fecha: 2026-12-02
Alcance: Frontend (`frontend/`)

## Intención y motivo

Agregar un tutorial tipo onboarding tour, corto y fácil de entender, pensado principalmente para personas a las que les cuesta usar tecnología. Debe explicar en lenguaje cotidiano qué hace cada parte importante de la pantalla, sin jerga técnica y sin extenderse de más.

Cuando una persona entra por primera vez a la página, el tutorial se muestra automáticamente con un botón claro de **"Saltar tutorial"** siempre visible para quien prefiera cerrarlo de inmediato. También queda un botón discreto de ayuda para volver a abrir el tutorial de la vista actual en cualquier momento.

## Metas, no-metas y anti-metas

### Metas
- Cubrir las 7 pantallas principales del sistema con 3 pasos breves por vista: inicio (`/`), búsqueda (`/buscar`), selección de asientos (`/asientos`), datos de compra (`/compra`), pago (`/pago`), mis tiquetes (`/confirmacion`) y panel operativo (`/panel`).
- Abrir el tutorial automáticamente la primera vez que el usuario entra a una pantalla cubierta, siempre que no haya elegido saltarlo.
- Mostrar en todo momento un botón visible con el texto **"Saltar tutorial"**, además de controles claros de navegación ("Anterior", "Siguiente" y "Entendido") y progreso ("Paso X de Y").
- Recordar en `localStorage` qué pantallas ya se completaron y si el usuario decidió saltar los tutoriales para no interrumpirlo de nuevo.
- Ofrecer un botón flotante accesible ("Tutorial") en las pantallas con guía para repetir el recorrido cuando la persona lo necesite.
- Funcionar en tema claro y oscuro, escritorio y móvil, con navegación por teclado (`Escape`, `ArrowRight`, `ArrowLeft`), contraste WCAG AA y respeto a `prefers-reduced-motion: reduce`.

### No-metas
- No modificar `backend/` ni guardar progreso del tutorial en servidor.
- No incluir tutorial en `/login`, `/restablecer` ni `/theme-test`.
- No obligar al usuario a interactuar con inputs reales para poder avanzar de paso.

### Anti-metas
- Nunca mostrarse encima del preloader (`PreloaderIntro`) ni del diorama inicial del bus en `/` antes de que aparezcan el buscador y las barras de navegación (`introComplete`).
- Nunca mostrarse encima de la cortina de transición entre rutas de `Layout.tsx` (540 ms) ni de la entrada animada del bus en `/buscar` (950 ms).
- Nunca dejar la tarjeta cortada fuera de la pantalla en móvil ni sin una forma evidente de salir.

## Enfoques evaluados

1. **Spotlight propio en React con `motion/react` (elegido):**
   Módulo ligero en `frontend/src/features/onboarding/` que renderiza un portal con recorte SVG sobre el elemento activo (`data-tour`), borde de enfoque y tarjeta flotante con los mismos tokens visuales del proyecto. Sin dependencias externas, compatible de entrada con React 19, Tailwind v4, tema claro/oscuro y las animaciones/intros existentes. El compromiso es mantener la lógica de posicionamiento y seguimiento del rectángulo en código propio.
2. **Integrar `driver.js` con CSS personalizado:**
   Resuelve recorte y colisiones con poco código propio, pero obliga a personalizar estilos y animaciones sobrescribiendo CSS de terceros, integrándose peor con el glassmorphism, los dos temas y `motion/react`.
3. **Tarjeta fija en esquina sin oscurecer el fondo:**
   Menos invasiva, pero menos efectiva para personas poco familiarizadas con interfaces web porque no aísla visualmente la zona que se está explicando.

El usuario eligió la **opción 1**.

## Comportamiento y reglas de negocio

### Inicio automático y persistencia por sesión (`sessionStorage`)
- Clave de almacenamiento: `transp-onboarding-session-v1` en `sessionStorage` (mismo criterio que `PreloaderIntro` y la intro de `/buscar`).
- Si el usuario salta o termina el tutorial y recarga la página (`F5`), no vuelve a mostrarse en esa pestaña; al abrir una pestaña o sesión nueva, sí se muestra una única vez tras la animación inicial del bus.
- **Regla de "Saltar tutorial":** al pulsar **"Saltar tutorial"** se cierra el tutorial actual y se activa `skippedAll = true` para no volver a abrirlo automáticamente en las siguientes pantallas durante esa sesión. Al completarlo con **"Entendido"** se marca esa pantalla como vista y la guía sí aparece al entrar por primera vez a la siguiente pantalla del recorrido. En cualquier momento el botón flotante **"Tutorial"** permite volver a abrir la guía de la vista actual.

### Sincronización con intros y transiciones
- En `/`: espera a que termine completamente la animación de scroll-in del bus saliendo del túnel y acomodándose (`preloaderDone` e `introComplete` en `useUiStore`, o `prefers-reduced-motion`), más ~550 ms para que terminen de entrar el buscador y las barras de navegación (`TopPillNav` y `LeftDock`).
- En `/buscar`: espera a que termine la intro corta del bus (el componente informa su estado listo al store).
- En todas las rutas: espera ~600 ms tras el cambio de ruta para que termine la cortina de transición de `Layout.tsx` antes de desplegar el spotlight.
- Si el usuario navega a otra ruta mientras un tutorial está abierto, el tutorial anterior se cierra limpiamente.

### Efecto visual de inicio tipo "Star Platinum: tiempo detenido"
- Al activarse el tutorial (y especialmente en `/` justo después de que el bus sale del túnel y se acomoda), se dispara una animación breve (~650 ms) inspirada en la detención del tiempo de Jotaro / Star Platinum:
  1. Una onda expansiva radial desde el centro de la pantalla (`clip-path: circle(0% at 50% 50%)` a `circle(150% at 50% 50%)`) con inversión cromática y giro de tono temporal (`backdrop-filter: invert(0.92) hue-rotate(195deg) saturate(1.75) contrast(1.15)`) que barre toda la vista y se disipa al instalarse el foco.
  2. Dos anillos concéntricos de energía en violeta (`#8B5CF6`), cian (`#38BDF8`) y dorado suave (`#E2CFAF`) que se expanden desde el centro con desaceleración física y un destello radial sutil en el pico del impacto.
  3. Mientras el tutorial permanece abierto, la capa externa al spotlight mantiene una desaturación fría (`saturate(0.28)` + veladura oscura) para reforzar visualmente que el resto de la pantalla quedó "congelado en el tiempo" mientras el elemento explicado conserva todo su color.
  4. Al cerrar el tutorial ("Saltar tutorial" o "Entendido"), una onda inversa rápida (~240 ms) devuelve el color y el movimiento normal ("el tiempo vuelve a correr").
- Con `prefers-reduced-motion: reduce`, el efecto de onda/inversión se omite por completo y el spotlight aparece de forma directa y sin destellos.

### Posicionamiento y soporte móvil
- Cada paso apunta a un selector `[data-tour="..."]`.
- Antes de mostrar el paso, se comprueba si el elemento existe y es visible (`width > 0 && height > 0`). Si un paso apunta a un bloque oculto en ese ancho de pantalla (por ejemplo, el panel lateral derecho en móvil de `/confirmacion`), se avanza automáticamente al siguiente paso visible o se muestra la tarjeta centrada sin recorte roto.
- Si el elemento está fuera del área visible, se desplaza suavemente al centro del viewport (`behavior: 'auto'` con `prefers-reduced-motion`).
- El rectángulo del spotlight se actualiza al redimensionar o hacer scroll.
- En escritorio la tarjeta se posiciona debajo o encima del elemento según espacio disponible (siempre dentro de márgenes seguros). En móvil (`< 640px`) se ancla como tarjeta compacta abajo o arriba según dónde quede el elemento resaltado para no taparlo ni salirse de pantalla.

## Pasos por pantalla (3 pasos por vista)

| Ruta | Paso 1 | Paso 2 | Paso 3 |
| --- | --- | --- | --- |
| `/` | `home-search` — Busca tu viaje (origen, destino, fecha y pasajeros) | `nav-top` — Menú principal (volver al inicio, servicios y tiquetes) | `nav-dock` — Accesos rápidos y cambio entre tema claro y oscuro |
| `/buscar` | `buscar-form` — Ajusta ciudades, fecha (Hoy/Mañana) y pasajeros | `buscar-filtros` — Filtra por franja horaria, comodidad u orden | `buscar-resultados` — Compara horarios y elige el botón de asientos |
| `/asientos` | `asientos-mapa` — Toca una silla libre para apartarla (máximo 5) | `asientos-resumen` — Revisa las sillas elegidas y el precio total | `asientos-continuar` — Botón para pasar a los datos de pasajeros |
| `/compra` | `compra-pasajeros` — Nombre completo y documento de cada viajero | `compra-contacto` — Correo y teléfono donde llegan los tiquetes | `compra-resumen` — Verifica el total y continúa al pago |
| `/pago` | `pago-temporizador` — Tiempo restante con tus sillas apartadas | `pago-metodos` — Escoge tarjeta, PSE o billetera digital | `pago-detalles` — Completa los datos y confirma el pago |
| `/confirmacion` | `tiquetes-filtros` — Busca por ciudad/código o filtra por estado | `tiquetes-lista` — Toca un tiquete para ver su pase y código QR | `tiquetes-detalle` — Descarga o imprime el PDF o compra otro viaje |
| `/panel` | `panel-metricas` — Tres medidores de ocupación, bloqueos y cupos críticos | `panel-salidas` — Lista de salidas con filtro por estado | `panel-alertas` — Avisos recientes de cupos, bloqueos y andenes |

## Arquitectura de archivos

- `frontend/src/features/onboarding/tour.types.ts` — Tipos de rutas, pasos y configuración.
- `frontend/src/features/onboarding/tour.steps.ts` — Textos y selectores `data-tour` de las 7 pantallas.
- `frontend/src/features/onboarding/onboarding.store.ts` — Store Zustand con persistencia en `localStorage` y control de pasos/readiness.
- `frontend/src/features/onboarding/OnboardingOverlay.tsx` — Portal (`z-[80]`), máscara SVG de spotlight, anillo de enfoque, tarjeta accesible con botón "Saltar tutorial" y manejo de teclado.
- `frontend/src/features/onboarding/OnboardingController.tsx` — Orquestador de auto-inicio según ruta/intro y botón flotante "Tutorial" (`z-40`, respetando `showIslands` y la barra móvil).
- Modificaciones mínimas en:
  - `frontend/src/components/shared/Layout.tsx` (montar `OnboardingController`).
  - `frontend/src/components/shared/TopPillNav.tsx` y `LeftDock.tsx` (atributos `data-tour`).
  - `frontend/src/features/hero-scroll/ScrollFrames.tsx` (atributo `data-tour="home-search"`).
  - `frontend/src/pages/Buscar.tsx` (atributos `data-tour` + señal de fin de intro).
  - `frontend/src/features/booking/SeatSelectionPage.tsx` (atributos `data-tour`).
  - `frontend/src/pages/Compra.tsx`, `Pago.tsx`, `Confirmacion.tsx`, `Panel.tsx` (atributos `data-tour`).

## Decisiones tomadas por diseño (abiertas a ajuste)

- Al pulsar **"Saltar tutorial"** se desactiva el auto-inicio en las pantallas siguientes (para no hacer saltar 7 veces a quien ya sabe usar la app), mientras que al terminar con **"Entendido"** sí continúa apareciendo una sola vez en cada pantalla nueva.
- El botón para volver a ver el tutorial se ubica como una píldora flotante discreta abajo a la derecha (encima del dock en móvil) para que sea fácil de localizar sin saturar la barra superior.
- Se omiten `/login` y `/restablecer` del recorrido por ser formularios simples de un único paso.
