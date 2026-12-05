"""ventas: central de tiquetes (sillas_viaje, compras, pasajeros, tiquetes, cancelaciones)

Tablas nuevas, no toca datos existentes. Lo importante:
- uq_silla_por_viaje: una fila por silla del bus en cada viaje.
- sillas_viaje.version: bloqueo optimista (dos compras no toman la misma silla).
- uq_tiquetes_silla_activa: índice único PARCIAL, solo un tiquete ACTIVO por
  silla del viaje (RN-03); los cancelados no cuentan, así la silla se revende.
- CHECK de enums, valores positivos y porcentaje entre 0 y 100.

Revision ID: d6f1b8c4e325
Revises: c5e9a3b7d214
Create Date: 2026-12-04 19:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd6f1b8c4e325'
down_revision: Union[str, Sequence[str], None] = 'c5e9a3b7d214'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('compras',
    sa.Column('id_compra', sa.Integer(), nullable=False),
    sa.Column('id_usuario', sa.Integer(), nullable=False),
    sa.Column('fecha_hora_creacion', sa.DateTime(timezone=True), nullable=False),
    sa.Column('fecha_hora_expiracion', sa.DateTime(timezone=True), nullable=False),
    sa.Column('valor_total', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('estado', sa.Enum('PENDIENTE_PAGO', 'PAGADA', 'EXPIRADA', 'CANCELADA', name='estadocompra', native_enum=False, length=20), nullable=False),
    sa.CheckConstraint("estado IN ('PENDIENTE_PAGO', 'PAGADA', 'EXPIRADA', 'CANCELADA')", name='ck_compras_estado_valido'),
    sa.CheckConstraint('valor_total >= 0', name='ck_compras_valor_total_no_negativo'),
    sa.PrimaryKeyConstraint('id_compra')
    )
    op.create_index(op.f('ix_compras_id_usuario'), 'compras', ['id_usuario'], unique=False)
    op.create_table('pasajeros',
    sa.Column('id_pasajero', sa.Integer(), nullable=False),
    sa.Column('tipo_documento', sa.Enum('CC', 'CE', 'TI', 'PASAPORTE', 'PPT', name='tipodocumento', native_enum=False, length=20), nullable=False),
    sa.Column('numero_documento', sa.String(length=30), nullable=False),
    sa.Column('nombres', sa.String(length=80), nullable=False),
    sa.Column('apellidos', sa.String(length=80), nullable=False),
    sa.CheckConstraint("tipo_documento IN ('CC', 'CE', 'TI', 'PASAPORTE', 'PPT')", name='ck_pasajeros_tipo_documento_valido'),
    sa.PrimaryKeyConstraint('id_pasajero'),
    sa.UniqueConstraint('tipo_documento', 'numero_documento', name='uq_documento_pasajero')
    )
    op.create_table('sillas_viaje',
    sa.Column('id_silla_viaje', sa.Integer(), nullable=False),
    sa.Column('id_viaje', sa.Integer(), nullable=False),
    sa.Column('id_silla', sa.Integer(), nullable=False),
    sa.Column('numero_silla', sa.Integer(), nullable=False),
    sa.Column('id_compra', sa.Integer(), nullable=True),
    sa.Column('estado', sa.Enum('DISPONIBLE', 'RESERVADA', 'VENDIDA', 'BLOQUEADA', name='estadosilla', native_enum=False, length=20), nullable=False),
    sa.Column('reservada_hasta', sa.DateTime(timezone=True), nullable=True),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.CheckConstraint("estado IN ('DISPONIBLE', 'RESERVADA', 'VENDIDA', 'BLOQUEADA')", name='ck_sillas_viaje_estado_valido'),
    sa.CheckConstraint('numero_silla > 0', name='ck_sillas_viaje_numero_silla_positivo'),
    sa.ForeignKeyConstraint(['id_compra'], ['compras.id_compra'], ),
    sa.PrimaryKeyConstraint('id_silla_viaje'),
    sa.UniqueConstraint('id_viaje', 'id_silla', name='uq_silla_por_viaje')
    )
    op.create_index(op.f('ix_sillas_viaje_id_compra'), 'sillas_viaje', ['id_compra'], unique=False)
    op.create_index(op.f('ix_sillas_viaje_id_viaje'), 'sillas_viaje', ['id_viaje'], unique=False)
    op.create_table('tiquetes',
    sa.Column('id_tiquete', sa.Integer(), nullable=False),
    sa.Column('id_compra', sa.Integer(), nullable=False),
    sa.Column('id_silla_viaje', sa.Integer(), nullable=False),
    sa.Column('id_pasajero', sa.Integer(), nullable=True),
    sa.Column('codigo', sa.String(length=20), nullable=False),
    sa.Column('valor', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('estado', sa.Enum('ACTIVO', 'CANCELADO', 'USADO', name='estadotiquete', native_enum=False, length=20), nullable=False),
    sa.Column('fecha_emision', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint("estado IN ('ACTIVO', 'CANCELADO', 'USADO')", name='ck_tiquetes_estado_valido'),
    sa.CheckConstraint('valor > 0', name='ck_tiquetes_valor_positivo'),
    sa.ForeignKeyConstraint(['id_compra'], ['compras.id_compra'], ),
    sa.ForeignKeyConstraint(['id_pasajero'], ['pasajeros.id_pasajero'], ),
    sa.ForeignKeyConstraint(['id_silla_viaje'], ['sillas_viaje.id_silla_viaje'], ),
    sa.PrimaryKeyConstraint('id_tiquete'),
    sa.UniqueConstraint('codigo')
    )
    op.create_index(op.f('ix_tiquetes_id_compra'), 'tiquetes', ['id_compra'], unique=False)
    op.create_index(op.f('ix_tiquetes_id_pasajero'), 'tiquetes', ['id_pasajero'], unique=False)
    op.create_index(op.f('ix_tiquetes_id_silla_viaje'), 'tiquetes', ['id_silla_viaje'], unique=False)
    op.create_index('uq_tiquetes_silla_activa', 'tiquetes', ['id_silla_viaje'], unique=True, postgresql_where=sa.text("estado = 'ACTIVO'"), sqlite_where=sa.text("estado = 'ACTIVO'"))
    op.create_table('cancelaciones',
    sa.Column('id_cancelacion', sa.Integer(), nullable=False),
    sa.Column('id_tiquete', sa.Integer(), nullable=False),
    sa.Column('fecha_hora', sa.DateTime(timezone=True), nullable=False),
    sa.Column('horas_anticipacion', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('porcentaje_reembolso', sa.Numeric(precision=5, scale=2), nullable=False),
    sa.Column('valor_reembolso', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.CheckConstraint('porcentaje_reembolso >= 0 AND porcentaje_reembolso <= 100', name='ck_cancelaciones_porcentaje_rango'),
    sa.CheckConstraint('valor_reembolso >= 0', name='ck_cancelaciones_valor_no_negativo'),
    sa.ForeignKeyConstraint(['id_tiquete'], ['tiquetes.id_tiquete'], ),
    sa.PrimaryKeyConstraint('id_cancelacion'),
    sa.UniqueConstraint('id_tiquete')
    )


def downgrade() -> None:
    op.drop_table('cancelaciones')
    op.drop_index('uq_tiquetes_silla_activa', table_name='tiquetes', postgresql_where=sa.text("estado = 'ACTIVO'"), sqlite_where=sa.text("estado = 'ACTIVO'"))
    op.drop_index(op.f('ix_tiquetes_id_silla_viaje'), table_name='tiquetes')
    op.drop_index(op.f('ix_tiquetes_id_pasajero'), table_name='tiquetes')
    op.drop_index(op.f('ix_tiquetes_id_compra'), table_name='tiquetes')
    op.drop_table('tiquetes')
    op.drop_index(op.f('ix_sillas_viaje_id_viaje'), table_name='sillas_viaje')
    op.drop_index(op.f('ix_sillas_viaje_id_compra'), table_name='sillas_viaje')
    op.drop_table('sillas_viaje')
    op.drop_table('pasajeros')
    op.drop_index(op.f('ix_compras_id_usuario'), table_name='compras')
    op.drop_table('compras')
