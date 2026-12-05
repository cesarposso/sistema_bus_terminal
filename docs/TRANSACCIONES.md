# Transacciones (unidad de trabajo)

Regla única para todo el backend:

| Capa | Qué hace con la base | Nunca |
|------|----------------------|-------|
| `repositories/` | `add`, consultas y `flush()` (manda los cambios y asigna ids) | `commit()` ni `rollback()` (hay una prueba que lo revisa) |
| `services/` | Decide dónde termina la operación: `confirmar(db)` de `app/core/database.py` (commit, o rollback si falla) | Llamar a un sistema externo con una transacción abierta |
| `routers/` | Nada: solo traduce errores a HTTP | — |

Así, una operación de varios pasos se guarda completa o no se guarda.

## Casos importantes

**Restablecer contraseña** (`RecuperacionService.restablecer`): gastar el token y
cambiar la contraseña van en la misma transacción. Si el cambio falla, el token
sigue sin usar. Pedir recuperación confirma el token y **después** manda el correo.

**Cobrar** (`services/pagos.procesar_pago`) y **reembolsar**
(`solicitar_reembolso`, `reintentar_reembolso`), en tres pasos:

1. Transacción 1: validar y guardar el registro `PENDIENTE` → commit. El PENDIENTE
   aparta la compra (índice único) o el saldo del pago (un reembolso PENDIENTE
   ya cuenta como reembolsado).
2. Llamar a la pasarela sin transacción abierta (solo variables locales).
3. Transacción 2, corta: releer el registro, guardar APROBADO/RECHAZADO o
   PROCESADO/FALLIDO → commit.

Cada llamada lleva una **referencia interna** (`PAGO-15`, `REEMBOLSO-3-1`) que
la pasarela usa como clave de idempotencia: si la misma operación llega dos
veces, la pasarela devuelve el primer resultado y no cobra ni devuelve dos veces.

**Si la pasarela no responde** (timeout, red caída) en el paso 2, NO se marca
rechazado: el cobro pudo haberse hecho. El registro queda `PENDIENTE` (sigue
apartando la compra o el saldo), se responde **503** ("La operación quedó en
verificación") y el log deja `CONCILIAR:`. Antes un timeout se guardaba como
RECHAZADO y el cliente podía pagar otra vez: cobro doble.

Si el paso 3 falla, pasa lo mismo: queda `PENDIENTE`, 503 y `CONCILIAR:`.

**Conciliar** (solo administrador, pasados 5 minutos): `POST /pagos/{id}/conciliar`
y `POST /pagos/reembolsos/{id}/conciliar` le preguntan a la pasarela por la
referencia interna y guardan lo que pasó de verdad. Si la pasarela nunca la
recibió, el pago queda RECHAZADO (se puede volver a pagar) y el reembolso
FALLIDO (se puede reintentar con una referencia nueva, `REEMBOLSO-3-2`).

**Pago aprobado de una compra que ya no vale** (venció, el viaje salió o se
canceló mientras se cobraba): en el paso 3 Ventas cierra la compra (CANCELADA,
sillas libres), Pagos devuelve el dinero completo (reembolso sin cancelación) y
al cliente se le responde **409**. Nunca queda "APROBADO sin tiquetes".

Probado en PostgreSQL 16: 10 cobros simultáneos de la misma compra → 1 aprobado,
1 sola llamada a la pasarela; 8 reembolsos de 60.000 sobre 100.000 → 1 procesado;
10 restablecimientos con el mismo token → 1 éxito. Mientras la pasarela trabaja
hay 0 conexiones "idle in transaction" (antes había 1 por petición).

## Ventas

`solicitar_reembolso` hace commit por su cuenta. Por eso Ventas **confirma primero
la cancelación** y luego llama a `solicitar_reembolso` (`services/ventas.py`, `cancelar_tiquete`); si el reembolso queda
FALLIDO, el admin lo reintenta (`POST /pagos/reembolsos/{id}/reintentar`).

## Bloqueos y orden (concurrencia)

Mismo orden en todo el backend, así dos peticiones nunca se esperan en círculo
(deadlock): **viaje → compras (por id) → sillas (por id)**.

| Operación | Qué bloquea |
|-----------|-------------|
| Reservar sillas | candado del usuario (`pg_advisory_xact_lock`), viaje `FOR SHARE`, compras que tienen esas sillas, sillas |
| Cancelar viaje, cambiar bus, iniciar, finalizar | viaje `FOR UPDATE`, luego bus/conductor o compras del viaje |
| Pagar (paso 1) | la compra, hasta guardar el PENDIENTE |
| Confirmar (paso 3) | el pago, luego la compra |
| Quitar pasajero, cancelar tiquete | la compra |
| Consultar una compra vencida | la compra con `SKIP LOCKED` (si está ocupada, no la toca) |

Probado en PostgreSQL con hilos simultáneos (`tests/test_ventas.py -k postgresql`):
misma silla, límite de compras del mismo cliente, sillas de reservas vencidas y
cancelar el viaje mientras se reserva.

## Tareas en segundo plano

El correo de los tiquetes (al pagar) y los reembolsos y correos de un viaje
cancelado salen **después de responder** (`BackgroundTasks`), con una sesión
de base propia. Así la respuesta no espera al SMTP ni a la pasarela por cada
comprador. Si fallan, queda el log (`CONCILIAR:` para los reembolsos).
