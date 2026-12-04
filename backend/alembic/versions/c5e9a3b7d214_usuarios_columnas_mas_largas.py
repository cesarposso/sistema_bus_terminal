"""usuarios: columnas del mismo tamaño que conductores

nombres y apellidos VARCHAR(30) -> 80, telefono 15 -> 20 (igual que en
conductores) y correo 50 -> 254 (el máximo que permite un correo, RFC 5321).
Solo se agranda: ningún dato existente se pierde.

Ojo con el downgrade: si alguien ya guardó un nombre de más de 30 letras o un
correo de más de 50, volver atrás falla (habría que recortar esos datos antes).

Revision ID: c5e9a3b7d214
Revises: b4d8f2a6c913
Create Date: 2026-12-04 13:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c5e9a3b7d214'
down_revision: Union[str, Sequence[str], None] = 'b4d8f2a6c913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (columna, tamaño viejo, tamaño nuevo)
CAMBIOS = [("nombres", 30, 80), ("apellidos", 30, 80), ("correo", 50, 254), ("telefono", 15, 20)]


def upgrade() -> None:
    with op.batch_alter_table("usuarios") as tabla:
        for columna, viejo, nuevo in CAMBIOS:
            tabla.alter_column(columna, existing_type=sa.String(viejo), type_=sa.String(nuevo), existing_nullable=False)


def downgrade() -> None:
    with op.batch_alter_table("usuarios") as tabla:
        for columna, viejo, nuevo in CAMBIOS:
            tabla.alter_column(columna, existing_type=sa.String(nuevo), type_=sa.String(viejo), existing_nullable=False)
