# Contrato API — Frontend <-> Backend

> **Regla principal:** El frontend genera sus tipos desde `/openapi.json` del backend; ningún lado cambia un campo sin avisar.

## 1. URL base y versionado

- Prefijo obligatorio de todos los endpoints de negocio: `/api/v1` (en el frontend, `VITE_API_URL` debe apuntar solo al origen, sin `/api/v1`, porque `schema.d.ts` ya incluye el prefijo).
- Healthcheck del servicio: `GET /health`
- Especificación OpenAPI: `GET /openapi.json` (y UI en `/docs`)

## 2. Convención de nombres (JSON)

- Todos los payloads JSON (request y response) usan **`camelCase`**.
  - Ejemplos: `idViaje`, `idRuta`, `fechaHoraSalida`, `cuposDisponibles`.
- En Python (Pydantic v2), los atributos internos pueden escribirse en `snake_case`, heredando de `BaseSchema` (`alias_generator=to_camel`, `populate_by_name=True`).

## 3. Formato de errores

Las respuestas de error (`4xx` / `5xx`) siguen el formato estándar de FastAPI:

```json
{
  "detail": "Descripción legible del error"
}
```

## 4. Fechas y horas

- Formato **ISO 8601** (ej. `"2026-11-27T08:30:00Z"` o con offset explícito).

## 5. Paginación

Los endpoints de listado usan paginación por offset/límite mediante query params `limite` y `desde`, y devuelven directamente un arreglo JSON:

- `GET /api/v1/usuarios`: `limite` (`1..100`, por defecto `100`), `desde` (`>= 0`, por defecto `0`)
- `GET /api/v1/operacion/viajes`: `limite` (`1..100`, por defecto `100`), `desde` (`0..1000000`, por defecto `0`)
- `GET /api/v1/operacion/viajes/buscar`: `limite` (`1..100`, por defecto `50`), `desde` (`0..1000000`, por defecto `0`)
- `GET /api/v1/ventas/compras/mias`: `limite` (`1..100`, por defecto `50`), `desde` (`0..1000000`, por defecto `0`)

## 6. Política de cancelación y reembolsos

Según la anticipación respecto a `fechaSalida` del viaje (siempre que el viaje siga en estado `PROGRAMADO` y no haya salido):

- **Más de 24 horas:** reembolso del **90 %** del valor del tiquete.
- **Entre 24 y 2 horas:** reembolso del **50 %** del valor del tiquete.
- **Menos de 2 horas (hasta antes de la salida):** reembolso del **0 %**. Se permite cancelar el tiquete y liberar la silla, sin generar solicitud de reembolso en Pagos.

## 7. Endpoints recientes por dominio

- **Identidad:** `POST /api/v1/auth/recuperar`, `POST /api/v1/auth/restablecer`
- **Operación (administrador):** `POST /api/v1/operacion/rutas/{idRuta}/activar`, `POST /api/v1/operacion/rutas/{idRuta}/desactivar`, `PATCH /api/v1/operacion/buses/{idBus}/estado`, `PATCH /api/v1/operacion/conductores/{idConductor}`, `PATCH /api/v1/operacion/conductores/{idConductor}/estado`
- **Ventas:** `GET /api/v1/ventas/tiquetes/{idTiquete}/cancelacion/simular`, `POST /api/v1/ventas/tiquetes/{idTiquete}/cancelar`, `POST /api/v1/ventas/cancelaciones/{idCancelacion}/reembolso`
- **Pagos:** `POST /api/v1/pagos/{idPago}/conciliar`, `POST /api/v1/pagos/reembolsos/{idReembolso}/conciliar`, `POST /api/v1/pagos/reembolsos/{idReembolso}/reintentar`

## 8. Sincronización de tipos en Frontend

Con el backend corriendo en `http://localhost:8000`, ejecutar desde `frontend/`:

```bash
npm run gen:api
```

Esto actualiza `frontend/src/api/schema.d.ts` (archivo generado, no editar manualmente).
