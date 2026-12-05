# Convención del backend (igual para todos los dominios)

Identidad, Operación, Pagos y Ventas siguen el mismo molde.
Si un dominio nuevo no se parece a estos cuatro, está mal.

```
routers/<dominio>.py       HTTP <-> servicio. Sin try/except, sin HTTPException.
services/<dominio>.py      Funciones de módulo: fn(db, ...). Reglas de negocio y confirmar(db).
repositories/<dominio>.py  Funciones de módulo: consultas, guardar() con flush(). Nunca commit.
models/ schemas/ enums/    Tablas, JSON (camelCase) y valores permitidos.
core/                      Lo que comparten todos: config, base de datos, seguridad, errores.
```

## Errores: `app/core/exceptions.py`

Los servicios lanzan **solo** estos errores; `main.py` los convierte en HTTP con
un único `@app.exception_handler(ErrorDeDominio)`. Respuesta: `{"detail": "..."}`.

| Error | HTTP | Ejemplo |
|-------|------|---------|
| `SolicitudInvalidaError` | 400 | Token de recuperación vencido |
| `NoAutenticadoError` | 401 | Credenciales inválidas, sesión vencida |
| `PermisoDenegadoError` | 403 | Cliente en endpoint de admin; admin contra otro admin |
| `NoEncontradoError` | 404 | No existe, o es de otro usuario |
| `ReglaNegocioError` | 409 | Duplicado, estado que no permite la acción |
| `ServicioNoDisponibleError` | 503 | La pasarela no está configurada |

Además, `IntegrityError` (choque en un índice único) → 409, `StaleDataError`
(dos peticiones cambiaron la misma silla, columna `version`) → 409 y la validación de
Pydantic → 422. Un servicio no define sus propios errores (hay una prueba).

## Quién hace la petición: `UsuarioAutenticado`

`usuario_actual`, `usuario_opcional` y `requiere_admin` (`core/dependencies.py`)
devuelven `UsuarioAutenticado(id_usuario, rol)`, no el modelo ORM `Usuario`.
Solo Identidad toca la tabla `usuarios`; los demás dominios guardan el id
(REF sin FK, como dice el MER) y, si necesitan nombre o correo, se lo piden a
`services.identidad.obtener_usuario(db, id)` (o `obtener_correo(db, id)`, que usa Ventas).

## Piezas compartidas (una sola definición)

| Pieza | Dónde | Para qué |
|-------|-------|----------|
| `ahora_utc()`, `a_utc()` | `app/core/tiempo.py` | Fechas siempre en UTC con zona |
| `columna_enum()`, `valor_de_enum()`, `positivo()` | `app/models/restricciones.py` | Enums como VARCHAR(20) + CHECK |
| `Dinero`, `FechaHoraUtc`, `BaseSchema` | `app/schemas/base.py` | Decimal exacto en Python y número en JSON; fechas que salen con "Z" |
| `guardar()` (add + flush) | `app/repositories/comun.py` | Antes había una copia en cada repositorio |
| Base de prueba (`sesion`, `cliente_bd`) | `tests/conftest.py` | SQLite en memoria nueva en cada prueba |

Hay una prueba que falla si alguna de estas se vuelve a copiar en un dominio.
Todas las fechas de respuesta usan `FechaHoraUtc` (Identidad, Operación y Pagos).

## Transacciones

Ver [TRANSACCIONES.md](TRANSACCIONES.md): repositorios con `flush()`, servicios
con `confirmar(db)`, sistemas externos fuera de la transacción.

## Puertos entre dominios (sin ciclos)

Ventas usa a Operación, Pagos e Identidad, así que esos tres **no pueden importar
Ventas**. Cuando necesitan algo de Ventas lo piden por un `Protocol` definido en
su propio archivo, y `main.py` les conecta la implementación al arrancar:

| Puerto (Protocol) | Definido en | Lo implementa | Se conecta con |
|-------------------|-------------|---------------|----------------|
| `VentasDeViaje` | `services/operacion.py` | `ventas_puertos.TiquetesDeViaje` | `configurar_ventas(...)` |
| `ConsultaCompras` | `services/pagos.py` | `ventas_puertos.ComprasDeVentas` | `configurar_compras(...)` |

Los adaptadores viven en `services/ventas_puertos.py`, aparte de los casos de
uso del cliente (`services/ventas.py`).

Si `main.py` no conecta un puerto, el valor por defecto **falla con 503**
(`VentasNoConectadas`, `ComprasNoDisponibles`) en vez de suponer "no hay nada
vendido". `SinVentas` queda solo para pruebas de Operación aislada.

Las pruebas reemplazan esas dependencias con `app.dependency_overrides`.

## Cada dominio usa solo sus tablas

Un servicio solo importa el repositorio y los modelos de **su** dominio. Lo de
otro dominio se pide a su servicio: Ventas usa `pagos.pago_aprobado_de_compra`,
`compras_con_pago_activo` y `estados_de_reembolso`, y de Operación
`obtener_viaje_para_vender`, `viaje_visible_al_publico`, `capacidad_del_viaje`...
Así, si un dominio se vuelve microservicio, solo cambian esas llamadas.
`tests/test_convencion.py` lo revisa.
