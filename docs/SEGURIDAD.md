# Seguridad del backend

Resultado de la auditoría de 14 puntos (diciembre 2026) y de lo que se corrigió
en la rama `fix/seguridad-backend`. Pruebas: `cd backend && pytest` (116 pasan).

> Después de traer esta rama hay que correr **`alembic upgrade head`** (migración
> `a7c3e91f5b20`). Si falla con *violates check constraint*, hay filas viejas
> con datos inválidos (precio 0, estado escrito a mano...): corrígelas en pgAdmin
> y vuelve a correrlo.

## Resumen por punto

| # | Punto | Antes | Ahora |
|---|-------|-------|-------|
| 1 | Entrar a `/admin` | `pagos.py` sin autenticación | Todo `/pagos` exige token; reintentar reembolsos solo ADMINISTRADOR. El guard de `/panel` va en la rama del frontend. |
| 2 | Cambiar el id en la URL (IDOR) | Cualquiera leía pagos/reembolsos ajenos | Cada pago guarda `id_usuario` (del token). Un id ajeno responde **404**. Rutas inactivas y viajes cancelados/finalizados solo los ve el admin; la vista pública del viaje ya no trae `idBus`, `idConductor` ni `idAdminCreador`. |
| 3 | API key en el navegador | Sin secretos | Sin cambios en backend (MSW se corrige en el frontend). |
| 4 | Editar el precio | El valor venía del JSON | `PagoCrear` ya **no tiene `valor`** (si se manda, 422). El total sale de la compra de Ventas (`ConsultaCompras`). Mientras Ventas no exista, `POST /pagos` responde **503**: no se le cree al cliente. |
| 5 | Pedir -1 unidades | Solo Pydantic | `CHECK (> 0)` en `pagos.valor`, `reembolsos.valor`, `viajes.precio`, `rutas.precio_base/distancia_km/duracion_estimada_min`, `buses.capacidad`, `sillas.numero`. |
| 6 | Falsear un pago | Sin sesión, pasarela simulada siempre | Exige sesión y que la compra sea del usuario. `PasarelaSimulada` solo funciona con `ENTORNO=desarrollo`; en producción responde 503. `POST /pagos/{id}/reembolsos` **se quitó de HTTP**: Ventas llama `services.pagos.solicitar_reembolso(...)` por dentro. |
| 7 | Canjear 100 veces (carreras) | Revisar-y-luego-actuar sin bloqueo | (a) índice único parcial `uq_pagos_compra_activa` + el pago se guarda PENDIENTE antes de ir a la pasarela; (b) reembolsos con `SELECT ... FOR UPDATE` sobre el pago; (c) token de recuperación con `UPDATE ... WHERE usado = false` atómico; (d) registro simultáneo con el mismo correo da 409, no 500. Probado en PostgreSQL con 10 peticiones simultáneas: 1 pago aprobado y 9 rechazados; 8 reembolsos de 60.000 sobre 100.000: solo 1 pasa. |
| 8 | Admin al registrarse | Protegido | Sin cambios. |
| 9 | Adivinar el código | Sin límite de intentos | Límites por IP: login y `/auth/token` 10/min, registro 10/hora, `/recuperar` 5 cada 15 min, `/restablecer` 10 cada 15 min. Por correo: 5 contraseñas malas bloquean esa cuenta 15 min. Responde **429** con `Retry-After`. |
| 10 | Prompt injection | No aplica | — |
| 11 | XSS | `nombres`/`apellidos` aceptaban `<script>` | Solo letras (con tildes), espacios, apóstrofo, guion y punto. |
| 12 | Subir archivos | No aplica | — |
| 13 | `.env` en Git | Hook débil y desactivado | Hook nuevo (detecta valores entre comillas, `JWT_SECRET`, `PASSWORD`, `TOKEN`, URLs con `usuario:clave@`, llaves privadas). Se activa solo con `npm install` en la raíz (script `prepare`). |
| 14 | Base de datos | Sin CHECK en enums, sin FK en SQLite | CHECK de valores en las 12 columnas enum, índice único `LOWER(correo)`, `PRAGMA foreign_keys=ON` en SQLite. `esquema.sql` regenerado. |

## Lo que cambia para el frontend

1. **Pagos exige sesión.** Todas las llamadas a `/api/v1/pagos` llevan `Authorization: Bearer <token>`.
2. **`POST /pagos` ya no recibe `valor`**: solo `{ "idCompra": 1, "metodo": "PSE" }`. Si se manda `valor`, responde 422.
3. Hasta que exista Ventas, `POST /pagos` responde **503** (no hay de dónde sacar el total). Usen el mock para la pantalla de pago.
4. **`POST /pagos/{id}/reembolsos` ya no existe.** El reembolso lo dispara la cancelación en Ventas.
5. `POST /pagos/reembolsos/{id}/reintentar` es solo para ADMINISTRADOR.
6. `GET /operacion/viajes/buscar` y `GET /operacion/viajes/{id}` (sin ser admin) ya **no traen `idBus`, `idConductor` ni `idAdminCreador`**. El panel del admin (`GET /operacion/viajes`) sí los trae.
7. `GET /operacion/rutas?incluirInactivas=true` sin token de admin responde **403**. Viajes cancelados o finalizados y rutas inactivas responden **404** a quien no es admin.
8. Login, registro y recuperación pueden responder **429** ("Demasiados intentos..."). Mostrar ese mensaje.
9. Nombres y apellidos con números o símbolos (`<`, `>`, `;`...) responden 422.
10. Regenerar tipos: `npm --prefix frontend run gen:api` con el backend encendido.

## Segunda auditoría (rama `fix/seguridad-backend-2`)

> Después de traer esta rama: **`alembic upgrade head`** (migración `b4d8f2a6c913`,
> agrega `usuarios.token_version`) y revisar que `SECRET_KEY` en `backend/.env`
> tenga al menos 32 caracteres. Pruebas: 137 pasan.

| Severidad | Hallazgo | Corrección |
|-----------|----------|------------|
| Media | El enlace de recuperación (con token) salía en texto plano en la consola y `NotificacionesConsola.enviados` / `PasarelaSimulada._transacciones` crecían sin límite | La consola muestra `token=***`. Solo con `ENTORNO=desarrollo` **y** `MOSTRAR_ENLACES_EN_CONSOLA=true` se ve completo. `enviados` guarda los últimos 50 y la pasarela simulada las últimas 1000 transacciones. Nueva `NotificacionesSMTP`; fuera de desarrollo la API no arranca sin `SMTP_HOST` y `SMTP_REMITENTE`. |
| Media | `POST /auth/logout` no invalidaba el JWT; restablecer la contraseña tampoco | Columna `usuarios.token_version`; cada JWT lleva `ver`. Logout, restablecer contraseña y bloquear/inactivar la cuenta suman 1, y todo token anterior responde **401**. Logout cierra la sesión en **todos** los dispositivos del usuario. |
| Media | `SECRET_KEY` vacía o corta ("1234") se aceptaba y fallaba solo en el primer login | `Settings` valida al cargar: mínimo 32 bytes, si no, la API (y `alembic`) no arranca y explica cómo generar una. Solo `ENTORNO=pruebas` (lo pone `tests/conftest.py`) la deja vacía. El error no imprime los valores de `.env`. |
| Baja | CORS con credenciales y `*` en métodos/cabeceras; `/docs` siempre público | `CORS_ORIGINS=*` no deja arrancar. Métodos: GET, POST, PUT, PATCH, DELETE, OPTIONS. Cabeceras: `Authorization`, `Content-Type`. `/docs`, `/redoc` y `/openapi.json` solo en desarrollo. |
| Baja | `IntegrityError` daba 500; un admin podía bloquear a otro; login decía "La cuenta no está activa" con la clave correcta | Manejador global: `IntegrityError` → **409** sin detalles de la base. `PATCH /usuarios/{id}/estado` sobre otro administrador → **403** (eso se hace en pgAdmin). Login de cuenta bloqueada o inactiva → "Credenciales inválidas", igual que una clave mala. |

### Lo que cambia para el frontend (segunda auditoría)

1. **Logout real:** el botón "Cerrar sesión" debe llamar `POST /api/v1/auth/logout` con el token **y luego** borrarlo de `localStorage`. Ese token deja de servir de inmediato, también en otras pestañas o equipos del mismo usuario.
2. Tras restablecer la contraseña, o si un admin bloquea la cuenta, cualquier petición con el token viejo responde **401**: mandar al usuario a `/login` (el manejo de 401 que ya exista sirve).
3. **Todos los usuarios deben volver a iniciar sesión** después de desplegar esta rama (los tokens viejos no traen `ver`).
4. Respuestas **409** nuevas: crear algo que choca con un dato existente al mismo tiempo (misma placa, mismo correo...). Mostrar el `detail`.
5. Bloquear a otro administrador desde `/panel` responde **403** ("No se puede cambiar el estado de otro administrador"). Conviene esconder ese botón cuando el usuario de la fila es ADMINISTRADOR.
6. Login de cuenta bloqueada ahora dice "Credenciales inválidas" (antes "La cuenta no está activa").
7. En producción **no hay `/docs` ni `/openapi.json`**: `npm run gen:api` se corre contra el backend local (`ENTORNO=desarrollo`).
8. CORS solo deja pasar `Authorization` y `Content-Type`. Si el frontend agrega otra cabecera propia, hay que sumarla en `backend/app/main.py`. El dominio de producción del frontend debe ir en `CORS_ORIGINS`.

## Pendiente cuando exista Ventas (Central de tiquetes)

`services/pagos.py` define el "puerto" que Pagos necesita:

```python
@dataclass(frozen=True)
class CompraPorPagar:
    id_compra: int
    id_usuario: int      # dueño de la compra
    total: Decimal       # calculado por Ventas, nunca por el cliente
    pendiente_de_pago: bool
```

Pasos:

1. En `services/ventas.py`, crear una clase con `obtener_compra(db, id_compra) -> CompraPorPagar | None` que lea la compra de la base.
2. Hacer que `get_consulta_compras()` (en `services/pagos.py`) devuelva esa clase en lugar de `ComprasNoDisponibles`.
3. Al cancelar un tiquete, llamar `services.pagos.solicitar_reembolso(db, pasarela, id_pago, id_cancelacion, valor)` con el valor de la política de cancelación.
4. Los códigos de tiquete deben generarse con `secrets.token_urlsafe(...)` (no secuenciales) y el endpoint para validarlos debe tener límite de intentos (`limitar_por_ip`).
5. Selección de sillas: bloqueo de fila (`with_for_update`) o índice único `(id_viaje, id_silla)` en la tabla de sillas vendidas para que dos personas no compren la misma silla.

## Fuera del código (producción)

- Pasarela real (Wompi, PayU, Mercado Pago) con confirmación por **webhook firmado**; implementar `PasarelaPago`.
- Si se corre con varios workers o servidores, mover el límite de intentos a Redis o al proxy (Nginx `limit_req`, Cloudflare). Detrás de un proxy, configurar `--forwarded-allow-ips` en uvicorn para ver la IP real.
- PostgreSQL: usuario de la app sin permisos de superusuario y la base sin acceso desde internet.
- Variables `VITE_*` del despliegue: nunca poner secretos (todo lo `VITE_*` queda visible en el navegador).
