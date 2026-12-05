# Subsistema Operación: rutas, flota y viajes

Dominio `operacion` del MER unificado: **Ciudad, Ruta, Bus, Silla, Conductor y Viaje**.
Prefijo de todos los endpoints: `/api/v1/operacion`. JSON en `camelCase`, fechas en ISO 8601
(las respuestas siempre salen en UTC, con `Z`). Errores: `404` si no existe, `409` si rompe una
regla de negocio, `422` si el JSON no cumple el formato.

## Endpoints

| Método | Ruta | Para qué |
|---|---|---|
| POST / GET | `/ciudades` | Crear / listar ciudades |
| POST / GET | `/rutas` | Crear / listar rutas (`?incluirInactivas=true` solo ADMINISTRADOR) |
| GET / PUT | `/rutas/{idRuta}` | Ver / modificar distancia, duración y precio base |
| POST | `/rutas/{idRuta}/desactivar` | Desactivar (no se puede con viajes pendientes) |
| POST / GET | `/buses` | Registrar (crea sus sillas) / listar |
| GET | `/buses/{idBus}` y `/buses/{idBus}/sillas` | Ver bus / sus sillas |
| PATCH | `/buses/{idBus}/estado` | `ACTIVO`, `EN_MANTENIMIENTO`, `INACTIVO` |
| POST / GET | `/conductores` | Registrar / listar |
| GET / PATCH | `/conductores/{id}` | Ver / actualizar teléfono o vencimiento de licencia |
| PATCH | `/conductores/{id}/estado` | `ACTIVO`, `SUSPENDIDO`, `RETIRADO` |
| POST / GET | `/viajes` | Programar / listar (`?estado=` y `?idRuta=` opcionales) |
| GET | `/viajes/buscar?idOrigen=&idDestino=&fecha=AAAA-MM-DD` | Búsqueda del cliente (día en hora Colombia; solo viajes PROGRAMADOS **con bus** y sin salir) |
| GET | `/viajes/{idViaje}` | Detalle |
| GET | `/viajes/{idViaje}/sillas` | Sillas del bus asignado (para la Central de tiquetes) |
| PUT | `/viajes/{idViaje}/bus` y `/viajes/{idViaje}/conductor` | Asignar bus / conductor |
| POST | `/viajes/{idViaje}/iniciar`, `/finalizar`, `/cancelar` | Cambiar el estado del viaje |

## Reglas de negocio

1. Ciudad única por nombre y departamento. Ruta entre ciudades distintas y sin repetir el par origen-destino.
2. Solo se programan viajes en rutas activas y con salida futura. Llegada estimada = salida + duración de la ruta. Sin precio, se usa el precio base.
3. Bus asignado: `ACTIVO` y sin otro viaje que se cruce en horario. Conductor: `ACTIVO`, licencia vigente el día de llegada, categoría C2 o C3, sin cruces.
4. Estados: `PROGRAMADO -> EN_CURSO -> FINALIZADO`, o `PROGRAMADO -> CANCELADO`. Para iniciar se necesita bus y conductor.
5. No se desactiva una ruta ni se saca de servicio un bus o conductor con viajes pendientes.
6. El buscador público solo muestra lo que se puede vender (lo mismo que `viaje_se_puede_vender`): un viaje sin bus no tiene sillas y no aparece.
7. No se cambia el bus de un viaje que ya tiene sillas vendidas (409).

## Lo que usa la Central de tiquetes (Ventas)

Ventas no lee las tablas de Operación directamente. Usa estas funciones de `app/services/operacion.py`
(o sus endpoints), así se puede separar en microservicio sin romper nada:

| Necesidad de Ventas | Función | Endpoint |
|---|---|---|
| Datos del viaje (precio, salida, estado) | `obtener_viaje(db, id_viaje)` | `GET /viajes/{id}` |
| Crear las `SillaViaje` del viaje | `obtener_sillas_de_viaje(db, id_viaje)` -> `idSilla`, `numero`, `ubicacion` | `GET /viajes/{id}/sillas` |
| ¿Se puede vender? | `viaje_se_puede_vender(viaje)` (PROGRAMADO, con bus y sin salir) | — |
| Política de cancelación | `viaje.horas_para_salida(ahora)` -> `Decimal` con 2 decimales | — |
| Búsqueda del cliente | `buscar_viajes_disponibles(db, origen, destino, fecha)` | `GET /viajes/buscar` |

### Lo que Operación le pide a Ventas (puerto `VentasDeViaje`)

La dependencia va en **un solo sentido**: Ventas puede importar Operación, pero
Operación **nunca** importa `app.services.ventas` (sería un ciclo; hay una prueba
que lo vigila). Lo que Operación necesita de Ventas está declarado como un
`Protocol` en `services/operacion.py`:

| Método | Cuándo lo llama Operación | Qué debe hacer Ventas |
|---|---|---|
| `hay_sillas_vendidas(db, id_viaje)` | Antes de cambiar el bus | `True` si hay tiquetes activos del viaje |
| `cancelar_tiquetes_del_viaje(db, id_viaje)` | Al cancelar el viaje, **dentro** de la misma transacción | Marcar tiquetes cancelados y registrar las cancelaciones. Sin commit y sin llamar a la pasarela |
| `despues_de_cancelar_viaje(db, id_viaje)` | Después del commit | Pedir los reembolsos con `services.pagos.solicitar_reembolso` (cada uno hace su propia transacción) |

Mientras Ventas no exista se usa `SinVentas` (nada vendido). Para conectarla, al
crear Ventas se agrega en `main.py`:

```python
from app.services import operacion, ventas
operacion.configurar_ventas(ventas.VentasDeViajeImpl())
```

## Aviso para el frontend

`GET /viajes` ahora devuelve datos reales. Los campos cambiaron respecto al ejemplo: `fechaSalida`
pasa a ser **`fechaHoraSalida`** y se agregan `fechaHoraLlegadaEstimada`, `idConductor` e
`idAdminCreador`. Regenerar tipos con `npm run gen:api`.

## Permisos (desde la rama feature/usuarios)

- **Públicos (sin token):** `GET /ciudades`, `GET /rutas`, `GET /rutas/{id}`, `GET /viajes/buscar`,
  `GET /viajes/{id}`, `GET /viajes/{id}/sillas`.
- **Solo ADMINISTRADOR (header `Authorization: Bearer <token>`):** todo lo demás (crear o modificar
  ciudades, rutas, buses, conductores y viajes, y los listados de buses, conductores y `GET /viajes`).
  Sin token responde 401; con token de un CLIENTE responde 403.
- `POST /viajes` ya **no recibe `idAdminCreador`**: se toma del token del administrador.
- Seguridad (ver `docs/SEGURIDAD.md`): quien no es administrador no ve rutas inactivas ni viajes CANCELADOS/FINALIZADOS (404), y la vista pública del viaje (`/viajes/buscar`, `/viajes/{id}`) no trae `idBus`, `idConductor` ni `idAdminCreador`.
