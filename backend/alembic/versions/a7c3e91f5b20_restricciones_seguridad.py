"""restricciones de seguridad (auditoría): CHECK, índices únicos y dueño del pago

- CHECK de valores permitidos en todas las columnas enum.
- CHECK (> 0) en dinero, capacidad, distancia, duración y número de silla.
- Índice único parcial: un solo pago PENDIENTE/APROBADO por compra.
- Índice único sobre LOWER(correo) en usuarios.
- Columna pagos.id_usuario (quién pagó; REF a identidad.usuarios, sin FK física).

Se usa ``batch_alter_table`` para que también funcione en SQLite. Los valores
de los enums se copian aquí a propósito: una migración es una foto fija y no
debe cambiar si mañana se edita app/enums.

Si ``alembic upgrade head`` falla con "violates check constraint", hay filas
viejas con datos inválidos (por ejemplo un precio en 0): corrígelas en pgAdmin
y vuelve a correr el comando.

Revision ID: a7c3e91f5b20
Revises: 67be3919d21a
Create Date: 2026-12-02 19:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c3e91f5b20'
down_revision: Union[str, Sequence[str], None] = '67be3919d21a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


TIPO_DOCUMENTO = ("CC", "CE", "TI", "PASAPORTE", "PPT")

# tabla -> [(columna, valores permitidos)]
ENUMS = {
    "usuarios": [
        ("tipo_documento", TIPO_DOCUMENTO),
        ("rol", ("CLIENTE", "ADMINISTRADOR")),
        ("estado", ("ACTIVO", "INACTIVO", "BLOQUEADO")),
    ],
    "pagos": [
        ("metodo", ("TARJETA_CREDITO", "TARJETA_DEBITO", "PSE", "BILLETERA_DIGITAL")),
        ("estado", ("PENDIENTE", "APROBADO", "RECHAZADO")),
    ],
    "reembolsos": [("estado", ("PENDIENTE", "PROCESADO", "FALLIDO"))],
    "buses": [("estado", ("ACTIVO", "EN_MANTENIMIENTO", "INACTIVO"))],
    "sillas": [("ubicacion", ("VENTANA", "PASILLO"))],
    "conductores": [
        ("tipo_documento", TIPO_DOCUMENTO),
        ("categoria_licencia", ("C1", "C2", "C3")),
        ("estado", ("ACTIVO", "SUSPENDIDO", "RETIRADO")),
    ],
    "viajes": [("estado", ("PROGRAMADO", "EN_CURSO", "FINALIZADO", "CANCELADO"))],
}

# tabla -> columnas que deben ser > 0
POSITIVOS = {
    "pagos": ["valor"],
    "reembolsos": ["valor"],
    "rutas": ["precio_base", "distancia_km", "duracion_estimada_min"],
    "buses": ["capacidad"],
    "sillas": ["numero"],
    "viajes": ["precio"],
}

PAGO_ACTIVO = "estado IN ('PENDIENTE', 'APROBADO')"


def _checks(tabla: str) -> list[tuple[str, str]]:
    """(nombre, condición) de todos los CHECK nuevos de una tabla."""
    checks = []
    for columna, valores in ENUMS.get(tabla, []):
        lista = ", ".join(f"'{v}'" for v in valores)
        checks.append((f"ck_{tabla}_{columna}_valido", f"{columna} IN ({lista})"))
    for columna in POSITIVOS.get(tabla, []):
        checks.append((f"ck_{tabla}_{columna}_positivo", f"{columna} > 0"))
    return checks


TABLAS = sorted(set(ENUMS) | set(POSITIVOS))


def upgrade() -> None:
    with op.batch_alter_table("pagos") as batch:
        batch.add_column(sa.Column("id_usuario", sa.Integer(), nullable=True))
        batch.create_index("ix_pagos_id_usuario", ["id_usuario"])

    for tabla in TABLAS:
        with op.batch_alter_table(tabla) as batch:
            for nombre, condicion in _checks(tabla):
                batch.create_check_constraint(nombre, condicion)

    op.create_index(
        "uq_pagos_compra_activa",
        "pagos",
        ["id_compra"],
        unique=True,
        postgresql_where=sa.text(PAGO_ACTIVO),
        sqlite_where=sa.text(PAGO_ACTIVO),
    )
    op.create_index("uq_usuarios_correo_lower", "usuarios", [sa.text("lower(correo)")], unique=True)


def downgrade() -> None:
    op.drop_index("uq_usuarios_correo_lower", table_name="usuarios")
    op.drop_index("uq_pagos_compra_activa", table_name="pagos")

    for tabla in reversed(TABLAS):
        with op.batch_alter_table(tabla) as batch:
            for nombre, _ in reversed(_checks(tabla)):
                batch.drop_constraint(nombre, type_="check")

    with op.batch_alter_table("pagos") as batch:
        batch.drop_index("ix_pagos_id_usuario")
        batch.drop_column("id_usuario")
