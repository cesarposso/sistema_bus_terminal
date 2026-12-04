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

Si el paso 3 falla, el registro queda `PENDIENTE`, se responde **503** ("La
operación quedó en verificación") y el log deja una línea `CONCILIAR:` con la
referencia de la pasarela. Con una pasarela real, ese PENDIENTE lo resuelve su
webhook o una conciliación manual en pgAdmin.

Probado en PostgreSQL 16: 10 cobros simultáneos de la misma compra → 1 aprobado,
1 sola llamada a la pasarela; 8 reembolsos de 60.000 sobre 100.000 → 1 procesado;
10 restablecimientos con el mismo token → 1 éxito. Mientras la pasarela trabaja
hay 0 conexiones "idle in transaction" (antes había 1 por petición).

## Ventas

`solicitar_reembolso` hace commit por su cuenta. Por eso Ventas **confirma primero
la cancelación** y luego llama a `solicitar_reembolso` (`services/ventas.py`, `cancelar_tiquete`); si el reembolso queda
FALLIDO, el admin lo reintenta (`POST /pagos/reembolsos/{id}/reintentar`).
