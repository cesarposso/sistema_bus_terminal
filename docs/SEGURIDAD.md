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
3. `POST /pagos` cobra el total que calcula Ventas (ver [VENTAS.md](VENTAS.md)). Si la compra venció, ya se pagó o le faltan pasajeros, responde 409.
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

## Ventas (Central de tiquetes): hecho

Lo que estaba pendiente aquí ya está en `services/ventas.py` (ver [VENTAS.md](VENTAS.md)):

1. `ComprasDeVentas` (`services/ventas_puertos.py`) implementa el puerto
   `ConsultaCompras` de Pagos y `main.py` lo conecta. El total sale de los tiquetes guardados.
2. Al aprobarse un pago, Ventas confirma la compra en la MISMA transacción
   (`confirmar_compra`); si ya no se puede, la cierra y Pagos devuelve el dinero (ver abajo).
3. Al cancelar, Ventas confirma la cancelación y luego llama `solicitar_reembolso`.
4. Códigos de tiquete con `secrets` (10 caracteres, sin 0/O/1/I/L) y ocultos hasta
   que la compra está PAGADA. Todavía no hay endpoint para validar códigos al abordar;
   cuando se haga, debe llevar `limitar_por_ip`.
5. Sillas: `SELECT ... FOR UPDATE` en orden fijo + columna `version` + índice único
   parcial `uq_tiquetes_silla_activa`. Probado con 10 clientes a la vez en PostgreSQL.

## Auditoría final (sobre `feature/ventas`)

| # | Problema | Arreglo |
|---|----------|---------|
| C1 | La tabla `pasajeros` era global: el primero que registraba una cédula se adueñaba de ella y, probando nombres, se sabía de quién era | Cada comprador tiene su libreta (`pasajeros.id_usuario`, único por comprador). Puede corregir nombres salvo que ya haya tiquetes pagados. Límite por usuario en `PUT /pasajeros` y en el autocompletar |
| C2 | Se podía pagar una compra de un viaje que ya salió o se canceló; iniciar el viaje no vencía las compras | Pagar, poner pasajeros y confirmar exigen que el viaje siga a la venta. Iniciar el viaje vence las compras sin pago |
| C3 | Un timeout de la pasarela se guardaba como RECHAZADO (cobro doble) y los reembolsos no tenían clave de idempotencia | Timeout = PENDIENTE + 503 + conciliación del admin. Referencia interna por operación (`PAGO-15`, `REEMBOLSO-3-1`) |
| C4 | Pago y "quitar pasajero" al mismo tiempo; si la compra no se confirmaba, el cliente recibía APROBADO sin tiquetes | La compra se bloquea al pagar. Si no se puede confirmar se cierra, se devuelve todo y se responde 409 |
| A1 | SMTP sin verificar certificado; el enlace de recuperación no tenía dominio | `starttls(context=ssl.create_default_context())`; `FRONTEND_URL` |
| A2 | El límite de 2 compras sin pagar se saltaba con peticiones simultáneas; el límite de reservas era por IP antes de autenticar | Candado por usuario en PostgreSQL; límites por usuario después de autenticar |
| A3 | El mapa de sillas mostraba viajes cancelados y finalizados | 404 para quien no es admin (misma regla que el detalle del viaje) |
| A4 | Operación sin bloqueos; cambiar el bus ignoraba pagos en curso y dejaba sillas huérfanas; no se contaban las sillas bloqueadas | `FOR UPDATE` en viaje, bus y conductor; pagos en curso cuentan como vendidas; se borran las sillas del bus anterior; se revisa que se bloquearon todas las sillas pedidas |
| A5 | Bloqueos mutuos al expirar compras; consultas que respondían 409 falsos | Orden viaje → compras → sillas; consultas con `SKIP LOCKED` |
| A6 | `/auth/token` sin límites de largo; el limitador crecía sin tope | Largo máximo; `/auth/token` solo en desarrollo; limitador con tope y LRU |
| A7 | Bloqueo de login solo por correo (cualquiera dejaba por fuera a otro); bloquear un usuario no invalidaba sus enlaces; un bloqueado podía restablecer | Clave IP + correo; restablecer levanta el bloqueo; bloquear invalida tokens y enlaces; solo ACTIVO restablece |
| A8 | Consultas N+1, listados sin paginar, SMTP y reembolsos dentro de la petición | `selectinload`; `limite`/`desde`; correos y reembolsos en segundo plano |
| M1 | JWT sin `exp` obligatorio; el tiempo del login delataba correos; recuperar sin espera | `require: exp, sub, ver`; Argon2 también para correos inexistentes; 5 min entre correos de recuperación |
| M2 | Ids o fechas enormes daban 500; 47,999 h se redondeaba a 48 h; horas negativas al cancelar un viaje que ya debía salir | 400 para datos fuera de rango; años 2020-2100; redondeo hacia abajo; horas mínimas 0 |
| M3 | Nombres de puros espacios; ILIKE con comodines en ciudades; `token_version` con actualización perdida; `estadoReembolso` nulo al cancelar; confirmar sin pasajeros | Validación tras quitar espacios; `lower()` + índice único funcional; incremento en SQL; se relee el estado; `confirmar` exige pasajeros |
| M4 | Sin conciliación; sin límite en `POST /pagos`; conexión caída tras reiniciar PostgreSQL; Argon2 sin tope de hilos; pasarela simulada sin candado | Endpoints `/conciliar`; límite por usuario y máximo 5 rechazos por compra; `pool_pre_ping`; semáforo; `Lock` |
| Bajos | Cabeceras, activar ruta, licencia al iniciar, código muerto | `nosniff` y `no-store`; `POST /rutas/{id}/activar`; se revisan bus y licencia al iniciar y al cambiar la licencia; se quitó `se_cruza_con`, `enviar_reembolso`, `oauth2_opcional` duplicado y copias de `guardar` |

### Lo que cambia para el frontend (auditoría final)

1. **`FRONTEND_URL`** en `backend/.env` (en producción, la dirección https del frontend). El correo de recuperación lleva `<FRONTEND_URL>/restablecer?token=...`: esa página debe leer `token` de la URL.
2. `POST /pagos` puede responder **503** "quedó en verificación" (no reintentar: mostrar "estamos confirmando tu pago" y consultar la compra en unos minutos) y **409** "se aprobó pero la compra ya no era válida, se devolvió el dinero".
3. `POST /auth/recuperar` solo manda un correo cada 5 minutos (la respuesta es la misma).
4. Listados con `limite` (máx. 100) y `desde`: `GET /usuarios`, `GET /operacion/viajes`, `GET /ventas/compras/mias` (por defecto 50).
5. `GET /ventas/viajes/{id}/sillas` responde 404 a clientes si el viaje está CANCELADO o FINALIZADO.
6. El autocompletar de pasajeros solo busca en la libreta del cliente; un documento ya usado con otro nombre ya no da 409 (se corrige), salvo que tenga tiquetes pagados.
7. `/auth/token` (el formulario de Swagger) solo existe en desarrollo; el frontend usa `/auth/login`.
8. Hay **429** nuevos (límite por usuario) en reservar, pasajeros, autocompletar y pagar.

## Fuera del código (producción)

- Pasarela real (Wompi, PayU, Mercado Pago) con confirmación por **webhook firmado**; implementar `PasarelaPago`.
- Si se corre con varios workers o servidores, mover el límite de intentos a Redis o al proxy (Nginx `limit_req`, Cloudflare). Detrás de un proxy, configurar `--forwarded-allow-ips` en uvicorn para ver la IP real.
- PostgreSQL: usuario de la app sin permisos de superusuario y la base sin acceso desde internet.
- Variables `VITE_*` del despliegue: nunca poner secretos (todo lo `VITE_*` queda visible en el navegador).
