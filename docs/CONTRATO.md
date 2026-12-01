# Contrato API — Frontend <-> Backend

> **Regla principal:** El frontend genera sus tipos desde `/openapi.json` del backend; ningún lado cambia un campo sin avisar.

## 1. URL base y versionado

- Prefijo obligatorio de todos los endpoints de negocio: `/api/v1` (en el frontend, `VITE_API_URL` debe apuntar solo al origen, sin `/api/v1`, porque `schema.d.ts` ya incluye el prefijo).
- Healthcheck del servicio: `GET /health`
- Especificación OpenAPI: `GET /openapi.json` (y UI en `/docs`)

## 2. Convención de nombres (JSON)

- Todos los payloads JSON (request y response) usan **`camelCase`**.
  - Ejemplos: `idViaje`, `idRuta`, `fechaHoraSalida`, `pageSize`.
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

Los listados paginados devuelven:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 20
}
```

## 6. Sincronización de tipos en Frontend

Con el backend corriendo en `http://localhost:8000`, ejecutar desde `frontend/`:

```bash
npm run gen:api
```

Esto actualiza `frontend/src/api/schema.d.ts` (archivo generado, no editar manualmente).
