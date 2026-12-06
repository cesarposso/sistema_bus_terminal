# Scripts de base de datos

`esquema.sql` es el esquema completo de la base `bus_terminal` (PostgreSQL 17), exportado con:

```
pg_dump -h localhost -U postgres -d bus_terminal --schema-only --no-owner --no-privileges -T alembic_version -f database/esquema.sql
```

Contiene solo la estructura (tablas, llaves, índices, restricciones), sin datos ni contraseñas.
Tablas (15): `usuarios`, `tokens_recuperacion`, `ciudades`, `rutas`, `buses`, `sillas`, `conductores`, `viajes`, `pagos`, `reembolsos`, `compras`, `pasajeros`, `sillas_viaje`, `tiquetes`, `cancelaciones`.

## Relación con Alembic

La fuente de verdad del esquema son las migraciones de `backend/alembic/versions/`.
Este archivo es una **foto** del resultado de aplicar todas las migraciones hasta
`e7a2c9d4f136` (auditoría final: pasajeros por comprador, reembolsos idempotentes y ciudades sin duplicados). Sirve para revisar el modelo de un vistazo
o para levantar la base sin Python.

- Para trabajar en el backend usa Alembic: `cd backend` y `alembic upgrade head`.
- Usa `esquema.sql` solo en una base vacía, y no mezcles los dos caminos en la misma base
  (este script no crea la tabla `alembic_version`, así que Alembic no sabría que ya está creada).
- Cada vez que se agregue una migración nueva, vuelve a generar este archivo con el comando de arriba.

## Cargar el esquema en una base nueva

```
createdb -h localhost -U postgres bus_terminal_copia
psql -h localhost -U postgres -d bus_terminal_copia -f database/esquema.sql
```
