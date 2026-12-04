# Convención del backend (igual para todos los dominios)

Identidad, Operación, Pagos y, cuando se haga, Ventas siguen el mismo molde.
Si un dominio nuevo no se parece a estos tres, está mal.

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
| `ServicioNoDisponibleError` | 503 | Falta Ventas, la pasarela no está configurada |

Además, `IntegrityError` (choque en un índice único) → 409 y la validación de
Pydantic → 422. Un servicio no define sus propios errores (hay una prueba).

## Quién hace la petición: `UsuarioAutenticado`

`usuario_actual`, `usuario_opcional` y `requiere_admin` (`core/dependencies.py`)
devuelven `UsuarioAutenticado(id_usuario, rol)`, no el modelo ORM `Usuario`.
Solo Identidad toca la tabla `usuarios`; los demás dominios guardan el id
(REF sin FK, como dice el MER) y, si necesitan nombre o correo, se lo piden a
`services.identidad.obtener_usuario(db, id)`.

## Piezas compartidas (una sola definición)

| Pieza | Dónde | Para qué |
|-------|-------|----------|
| `ahora_utc()`, `a_utc()` | `app/core/tiempo.py` | Fechas siempre en UTC con zona |
| `columna_enum()`, `valor_de_enum()`, `positivo()` | `app/models/restricciones.py` | Enums como VARCHAR(20) + CHECK |
| `Dinero`, `FechaHoraUtc`, `BaseSchema` | `app/schemas/base.py` | Decimal exacto en Python y número en JSON; fechas que salen con "Z" |
| Base de prueba (`sesion`, `cliente_bd`) | `tests/conftest.py` | SQLite en memoria nueva en cada prueba |

Hay una prueba que falla si alguna de estas se vuelve a copiar en un dominio.
Todas las fechas de respuesta usan `FechaHoraUtc` (Identidad, Operación y Pagos).

## Transacciones

Ver [TRANSACCIONES.md](TRANSACCIONES.md): repositorios con `flush()`, servicios
con `confirmar(db)`, sistemas externos fuera de la transacción.
