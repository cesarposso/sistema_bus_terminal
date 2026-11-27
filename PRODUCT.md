# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Pasajeros de transporte intermunicipal:** consultan rutas, horarios y tarifas, seleccionan silla en tiempo real y completan la compra de tiquetes desde escritorio o móvil.
- **Operadores y administradores de terminal:** supervisan ocupación de flota, bloqueos activos en tiempo real, estado de viajes y métricas operativas críticas.

## Product Purpose

Sistema web de reservas y gestión de terminal de buses intermunicipales inspirado en Expreso Brasilia, diseñado como frontend desacoplado en Vite + React + TypeScript + Tailwind CSS v4 para integrarse con microservicios en Rust (Identidad, Operación, Ventas y Pagos) mediante API REST, WebSockets (bloqueo temporal de asientos en tiempo real) y soporte offline.

## Positioning

Separa intencionalmente la experiencia pública inmersiva —donde el diorama del bus saliendo del túnel ocupa un lienzo 100% limpio antes de revelar la interfaz— de una cabina operativa sobria y precisa para selección de asientos, checkout y panel de flota.

## Operating Context

Desarrollo frontend en `frontend/` sobre datos simulados locales (MSW para REST y mock WebSocket en fases siguientes) sin modificar la carpeta `backend/` ni romper los contratos OpenAPI compartidos.

## Capabilities and Constraints

- Soporte completo de tema claro y oscuro con transición radial desde el control de tema.
- Flujo de reserva multipaso (`/`, `/buscar`, `/asientos`, `/compra`, `/pago`, `/confirmacion`, `/login`, `/panel`).
- Sincronización en tiempo real de sillas mediante WebSockets y degradación controlada offline.
- Restricciones de trabajo: no modificar `backend/` ni realizar commits automáticos.

## Brand Commitments

- Marca de interfaz: **TRANS-P** (inspiración Expreso Brasilia).
- Paleta salvia/pizarra documentada en `.impeccable/referencias/` y `frontend/DESIGN.md`.
- Tipografía: `Space Grotesk` para titulares y `Inter` con `font-variant-numeric: tabular-nums` para datos y tarifas.

## Evidence on Hand

- Referencias visuales en `.impeccable/referencias/`: `paleta-salvia.jpeg`, `referencia-ui-bento.jpeg`, `lusion-ref.png`, `lusion-ref-2.png`.
- Secuencia real de 180 fotogramas del diorama del bus en `frontend/public/frames/ezgif-frame-001.jpg` a `ezgif-frame-180.jpg`.

## Product Principles

1. **Lienzo limpio primero:** durante la secuencia inicial del diorama público, ninguna isla ni formulario obstruye la escena hasta que el bus llega a la parada.
2. **Contención operativa:** el checkout y el panel de gestión eliminan animaciones decorativas y resaltan únicamente datos críticos.
3. **Cifras estables:** toda tarifa, horario, placa, silla y métrica usa dígitos tabulares (`tabular-nums`).
4. **Accesibilidad y movimiento reducido:** navegación por teclado y `prefers-reduced-motion: reduce` respetados en toda la aplicación.

## Accessibility & Inclusion

Contraste mínimo WCAG AA en ambos temas (claro y oscuro), navegación completa por teclado (incluyendo botón de salto accesible en la secuencia inicial), estados no dependientes únicamente del color y desactivación de animaciones de desplazamiento cuando `prefers-reduced-motion: reduce` está activo.
