# Ventas (Central de tiquetes)

Dominio de reservas y ventas: `SillaViaje`, `Compra`, `Pasajero`, `Tiquete` y
`Cancelacion` (MER unificado). Prefijo: `/api/v1/ventas`.

## Flujo de compra

```
M03  GET  /ventas/viajes/{idViaje}/sillas          mapa (público)
M03  POST /ventas/compras                          {idViaje, idsSilla:[...]}  -> 201, PENDIENTE_PAGO, 10 min
M04  PUT  /ventas/compras/{id}/pasajeros           {pasajeros:[{idTiquete, tipoDocumento, numeroDocumento, nombres, apellidos}]}
M04  DELETE /ventas/compras/{id}/tiquetes/{idTiq}  quita un pasajero y libera su silla
M05  POST /pagos                                   {idCompra, metodo}  (dominio Pagos)
M06  GET  /ventas/compras/{id}                     PAGADA, con el código de cada tiquete
```

1. Al reservar se crea la compra y **un tiquete por silla, todavía sin pasajero**
   (`tiquete.pasajero = null`). El valor del tiquete es el precio del viaje en ese
   momento y ya no cambia (RN-10).
2. El cliente pone los pasajeros. Cuando todos los tiquetes tienen pasajero,
   `listaParaPagar` es `true`.
3. `POST /pagos`: si la pasarela aprueba, en la misma transacción la compra pasa a
   PAGADA y las sillas a VENDIDA. Después de responder se envía el correo con los
   códigos (RF-20 a RF-22).
   - Si mientras se cobraba la compra dejó de valer (venció, el viaje salió o se
     canceló), se cierra, se devuelve el dinero completo y se responde 409.
   - Si la pasarela no responde, el pago queda en verificación (503) y el admin
     lo concilia (ver TRANSACCIONES.md).

## Endpoints

| Método y ruta | Quién | RF |
|---------------|-------|----|
| `GET /ventas/viajes/{id}/sillas` | Público (cancelados y finalizados: solo admin) | RF-14 |
| `POST /ventas/compras` | Cliente | RF-15 |
| `GET /ventas/compras/mias?limite=&desde=` | Cliente | RF-23 |
| `GET /ventas/compras/{id}` | Dueño o admin | RF-21 |
| `PUT /ventas/compras/{id}/pasajeros` | Dueño | RF-16 |
| `DELETE /ventas/compras/{id}/tiquetes/{idTiquete}` | Dueño | RF-16 |
| `GET /ventas/pasajeros?tipoDocumento=&numeroDocumento=` | Cliente (autocompletar) | HU-03 |
| `GET /ventas/tiquetes/{id}/cancelacion/simular` | Dueño | RF-24 |
| `POST /ventas/tiquetes/{id}/cancelar` | Dueño | RF-24, RF-25 |
| `GET /ventas/viajes/{id}/ventas` | Admin | RF-28 |
| `POST /ventas/cancelaciones/{id}/reembolso` | Admin | RF-25 (si quedó sin reembolso) |

Un id de otro cliente responde **404** (no se revela que existe).

## Reglas

| Regla | Dónde |
|-------|-------|
| RN-01: 1 a 5 sillas, mismo viaje | `CompraCrear` (422) y `Compra.reservar_silla` |
| RN-02: 10 minutos; luego EXPIRADA | `Compra.MINUTOS_RESERVA`, `_expirar_si_corresponde` |
| RN-03: un tiquete ACTIVO por silla | `FOR UPDATE` + `SillaViaje.version` + índice `uq_tiquetes_silla_activa` |
| RN-04: solo viajes PROGRAMADOS con bus y sin salir | `operacion.viaje_se_puede_vender`, al reservar, poner pasajeros, pagar y confirmar |
| RN-05: >= 48 h 90 %, 24-48 h 70 %, 2-24 h 50 %, < 2 h no se cancela | `Cancelacion.TABLA_REEMBOLSO` |
| RN-06: viaje cancelado por la empresa: 100 % y correo | `ventas_puertos.TiquetesDeViaje` (puerto de Operación) |
| RN-10: precio fijo al reservar | `Tiquete.valor` |

### Vencimiento (RN-02) sin procesos aparte

No hay un "reloj" corriendo: la compra se expira **al pasar**, cuando alguien
la consulta o cuando otro cliente quiere una de sus sillas.

- Desde el minuto 10 ya no se puede pagar ni modificar.
- Las sillas se guardan **2 minutos más** (`Compra.MARGEN_PAGO`): si el cobro ya
  estaba en la pasarela, termina sin que otro tome la silla.
- Si la compra tiene un pago PENDIENTE o APROBADO, no se expira nunca.
- En el mapa, una reserva vencida se ve DISPONIBLE.
- Al consultar se expira con `SKIP LOCKED`: si otra petición está usando la
  compra, la consulta no espera ni responde 409.
- Cuando el viaje inicia, vencen todas las compras sin pago.

### Otras protecciones

- Máximo 2 compras sin pagar por cliente (con un candado por usuario en
  PostgreSQL, así no se salta con peticiones simultáneas) y límites por usuario:
  20 reservas, 30 cambios de pasajeros y 30 autocompletados cada 10 minutos.
- Con un pago en proceso no se pueden quitar pasajeros: cambiaría el total que
  ya se está cobrando. Además, si el total no coincide con lo cobrado, la compra
  no se confirma y queda el aviso `CONCILIAR` en el log.
- **Cada cliente tiene su propia libreta de pasajeros** (`pasajeros.id_usuario`).
  Antes la tabla era global: el primero que registraba una cédula se adueñaba de
  ella y, probando nombres, se sabía a quién pertenecía. Ahora:
  - El mismo documento con otro nombre corrige el nombre en la libreta del
    cliente, salvo que ese pasajero ya tenga tiquetes PAGADOS (409).
  - El autocompletar solo busca en la libreta del cliente.
- El código del tiquete (10 caracteres con `secrets`) es `null` hasta que la
  compra está PAGADA.

## Cancelaciones y reembolsos

1. Se registra la `Cancelacion`, el tiquete queda CANCELADO y la silla DISPONIBLE.
   Esto se **confirma primero**.
2. Después se pide el reembolso a Pagos (`solicitar_reembolso`, fuera de la
   transacción, ver TRANSACCIONES.md).
   - Si la pasarela lo rechaza: reembolso FALLIDO; el admin usa
     `POST /pagos/reembolsos/{id}/reintentar`.
   - Si ni siquiera se pudo crear (pasarela caída): log `CONCILIAR`; el admin usa
     `POST /ventas/cancelaciones/{id}/reembolso`.

Viaje cancelado por la empresa (`POST /operacion/viajes/{id}/cancelar`):

- Dentro de la transacción de Operación: tiquetes pagados → Cancelacion del 100 %;
  compras sin pagar → CANCELADA.
- Después del commit: un reembolso por cada cancelación y un correo por comprador.

## Puertos (para que no haya ciclos)

Operación y Pagos **no importan Ventas**. Los adaptadores están en
`services/ventas_puertos.py` y `main.py` los conecta:

- `operacion.configurar_ventas(ventas_puertos.TiquetesDeViaje())`
- `pagos.configurar_compras(ventas_puertos.ComprasDeVentas())`

`ComprasDeVentas.confirmar_compra(db, id_compra, valor_pagado)` corre en la misma
transacción en la que Pagos guarda el pago APROBADO. `TiquetesDeViaje` también
cierra las compras vencidas al cambiar el bus (y borra las sillas del bus
anterior) y al iniciar el viaje.

Ventas tampoco lee tablas de Pagos ni de Operación: usa sus servicios
(`pagos.pago_aprobado_de_compra`, `compras_con_pago_activo`, `estados_de_reembolso`).

## Qué cambió del modelo original (models/ventas.py y enums/ventas.py)

| Antes | Ahora | Por qué |
|-------|-------|---------|
| `enums/__init__.py` no exportaba los enums de Ventas | Exporta `EstadoSilla`, `EstadoCompra`, `EstadoTiquete` | El `import` fallaba |
| `TipoDocumento.DNI` | Se quitó | No existe en el enum (CC, CE, TI, PASAPORTE, PPT) |
| `ahora_utc`, `a_utc`, `_enum` copiados | Se importan de `core/tiempo.py` y `models/restricciones.py` | Una sola definición (hay prueba) |
| Reembolso 24 h → 80 %, 12 h → 50 % | 48 h → 90 %, 24 h → 70 %, 2 h → 50 %, < 2 h no | RN-05 de la ERS |
| Sin CHECK | CHECK de enums, `valor > 0`, porcentaje 0-100 | Última barrera en la base |
| `nombres`/`apellidos` de 60 | 80 | Igual que usuarios y conductores |
| Código con `uuid4().hex[:10]` | `secrets`, sin letras confusas | Que no se pueda adivinar |
| Sin índice para RN-03 | `uq_tiquetes_silla_activa` (único parcial) | La base impide dos tiquetes activos en la misma silla |
| `StaleDataError` daba 500 | 409 | `main.py` |
| `agregar_pasajero(pasajero, silla, precio)` | `reservar_silla(silla, precio)` + `asignar_pasajero(tiquete, pasajero)` | En la ERS primero se reservan sillas (M03) y después se ponen pasajeros (M04) |
| `Tiquete.id_pasajero` obligatorio | Opcional mientras se llenan los datos | Por lo mismo |
| Sin caso de viaje cancelado | `cancelar_por_viaje` con 100 % | RN-06 |
| `models/__init__.py` no importaba ventas | Lo importa | Si no, Alembic no ve las tablas |
| Sin migración | `d6f1b8c4e325_ventas_central_de_tiquetes` | Crea las 5 tablas |
| Pasajeros globales | Libreta por comprador (`e7a2c9d4f136_auditoria_final`) | Auditoría final, C1 |

## Pruebas

`tests/test_ventas.py`: flujo completo, sillas repetidas, vencimiento, margen de
pago, IDOR, pasajeros, cancelaciones (90/70/50 y < 2 h), viaje cancelado,
pasarela caída, índice parcial y bloqueo optimista.

Carreras reales en PostgreSQL: 10 clientes piden las mismas 2 sillas en distinto
orden (gana uno); 8 reservas simultáneas del mismo cliente (pasan 2); sillas de
una reserva vencida pedidas por varios a la vez (sin deadlocks); cancelar el
viaje mientras se reserva (no queda nada pendiente):

```bash
# base vacía SOLO para esta prueba (la borra y la vuelve a crear)
set PRUEBAS_POSTGRES_URL=postgresql+psycopg://postgres:TU_CLAVE@localhost:5432/bus_pruebas
pytest tests/test_ventas.py -k postgresql
```

## Pendiente

- RN-05 es una propuesta del equipo: falta validarla con el profesor.
- No hay endpoint para validar el código al abordar ni para marcar USADO.
- Si se quiere, un proceso programado puede expirar compras vencidas en lote;
  hoy se hace al pasar, que basta para que las sillas se liberen.
