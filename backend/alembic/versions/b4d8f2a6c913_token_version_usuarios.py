"""token_version en usuarios (revocar JWT al cerrar sesión o cambiar contraseña)

Cada JWT lleva el número ``ver``. Si no coincide con ``usuarios.token_version``
el token se rechaza. Al cerrar sesión, restablecer la contraseña o bloquear la
cuenta se suma 1 y todos los tokens anteriores dejan de servir.

Las filas que ya existen quedan con 0 (``server_default``), así que nadie pierde
la cuenta; solo deben volver a iniciar sesión (los tokens viejos no traen "ver").

Revision ID: b4d8f2a6c913
Revises: a7c3e91f5b20
Create Date: 2026-12-02 20:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b4d8f2a6c913'
down_revision: Union[str, Sequence[str], None] = 'a7c3e91f5b20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("usuarios") as tabla:
        tabla.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("usuarios") as tabla:
        tabla.drop_column("token_version")
