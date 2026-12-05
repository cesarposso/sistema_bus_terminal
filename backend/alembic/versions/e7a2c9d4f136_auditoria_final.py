"""auditoría final: pasajeros por comprador, reembolsos idempotentes, ciudades sin duplicados

- pasajeros.id_usuario: cada comprador tiene su propia libreta de pasajeros.
  Cambia el único (tipo, número) por (id_usuario, tipo, número). Las filas que
  ya existen se reparten: si dos clientes usaron el mismo documento, cada uno
  queda con su copia y sus tiquetes apuntan a ella. Los pasajeros que nunca
  tuvieron tiquete se borran (no se sabe de quién eran).
- reembolsos.intentos: número de intento; forma la referencia interna que la
  pasarela usa como clave de idempotencia (REEMBOLSO-<id>-<intento>).
- reembolsos.id_cancelacion pasa a opcional: la devolución completa de un pago
  aprobado para una compra que ya no se podía confirmar no tiene cancelación.
- ciudades: el único (nombre, departamento) ahora no distingue mayúsculas
  (índice sobre lower(...)). Si falla, hay dos ciudades iguales escritas con
  otras mayúsculas: une o renombra una en pgAdmin y vuelve a correr el comando.

Revision ID: e7a2c9d4f136
Revises: d6f1b8c4e325
Create Date: 2026-12-05 03:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e7a2c9d4f136'
down_revision: Union[str, Sequence[str], None] = 'd6f1b8c4e325'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _repartir_pasajeros() -> None:
    """Llena pasajeros.id_usuario con el dueño de la compra de sus tiquetes."""
    conexion = op.get_bind()
    usos = conexion.execute(sa.text(
        "SELECT DISTINCT t.id_pasajero, c.id_usuario FROM tiquetes t "
        "JOIN compras c ON c.id_compra = t.id_compra "
        "WHERE t.id_pasajero IS NOT NULL ORDER BY t.id_pasajero, c.id_usuario"
    )).all()
    ya_tiene_dueno: set[int] = set()
    for id_pasajero, id_usuario in usos:
        if id_pasajero not in ya_tiene_dueno:
            ya_tiene_dueno.add(id_pasajero)
            conexion.execute(
                sa.text("UPDATE pasajeros SET id_usuario = :u WHERE id_pasajero = :p"),
                {"u": id_usuario, "p": id_pasajero},
            )
            continue
        # Otro cliente usó el mismo documento: se le hace su propia copia.
        datos = conexion.execute(
            sa.text("SELECT tipo_documento, numero_documento, nombres, apellidos FROM pasajeros WHERE id_pasajero = :p"),
            {"p": id_pasajero},
        ).one()
        nuevo = conexion.execute(
            sa.text(
                "INSERT INTO pasajeros (id_usuario, tipo_documento, numero_documento, nombres, apellidos) "
                "VALUES (:u, :t, :n, :no, :a) RETURNING id_pasajero"
            ),
            {"u": id_usuario, "t": datos[0], "n": datos[1], "no": datos[2], "a": datos[3]},
        ).scalar_one()
        conexion.execute(
            sa.text(
                "UPDATE tiquetes SET id_pasajero = :nuevo WHERE id_pasajero = :p "
                "AND id_compra IN (SELECT id_compra FROM compras WHERE id_usuario = :u)"
            ),
            {"nuevo": nuevo, "p": id_pasajero, "u": id_usuario},
        )
    conexion.execute(sa.text("DELETE FROM pasajeros WHERE id_usuario IS NULL"))


def upgrade() -> None:
    # --- pasajeros por comprador
    with op.batch_alter_table('pasajeros') as batch:
        batch.add_column(sa.Column('id_usuario', sa.Integer(), nullable=True))
        batch.drop_constraint('uq_documento_pasajero', type_='unique')
    _repartir_pasajeros()
    with op.batch_alter_table('pasajeros') as batch:
        batch.alter_column('id_usuario', existing_type=sa.Integer(), nullable=False)
        batch.create_index('ix_pasajeros_id_usuario', ['id_usuario'])
        batch.create_unique_constraint(
            'uq_pasajero_por_comprador', ['id_usuario', 'tipo_documento', 'numero_documento']
        )

    # --- reembolsos
    with op.batch_alter_table('reembolsos') as batch:
        batch.add_column(sa.Column('intentos', sa.Integer(), nullable=False, server_default='1'))
        batch.alter_column('id_cancelacion', existing_type=sa.Integer(), nullable=True)

    # --- ciudades: único sin importar mayúsculas
    with op.batch_alter_table('ciudades') as batch:
        batch.drop_constraint('uq_ciudad_nombre_departamento', type_='unique')
    op.create_index(
        'uq_ciudad_nombre_departamento',
        'ciudades',
        [sa.text('lower(nombre)'), sa.text('lower(departamento)')],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index('uq_ciudad_nombre_departamento', table_name='ciudades')
    with op.batch_alter_table('ciudades') as batch:
        batch.create_unique_constraint('uq_ciudad_nombre_departamento', ['nombre', 'departamento'])

    # Las devoluciones sin cancelación no caben en el esquema anterior.
    op.execute("DELETE FROM reembolsos WHERE id_cancelacion IS NULL")
    with op.batch_alter_table('reembolsos') as batch:
        batch.alter_column('id_cancelacion', existing_type=sa.Integer(), nullable=False)
        batch.drop_column('intentos')

    # Vuelve a un solo pasajero por documento (se queda el de id más bajo).
    op.execute(
        "UPDATE tiquetes SET id_pasajero = (SELECT MIN(p2.id_pasajero) FROM pasajeros p1 "
        "JOIN pasajeros p2 ON p2.tipo_documento = p1.tipo_documento AND p2.numero_documento = p1.numero_documento "
        "WHERE p1.id_pasajero = tiquetes.id_pasajero) WHERE id_pasajero IS NOT NULL"
    )
    op.execute(
        "DELETE FROM pasajeros WHERE id_pasajero NOT IN (SELECT MIN(id_pasajero) FROM pasajeros "
        "GROUP BY tipo_documento, numero_documento)"
    )
    with op.batch_alter_table('pasajeros') as batch:
        batch.drop_constraint('uq_pasajero_por_comprador', type_='unique')
        batch.drop_index('ix_pasajeros_id_usuario')
        batch.drop_column('id_usuario')
        batch.create_unique_constraint('uq_documento_pasajero', ['tipo_documento', 'numero_documento'])
