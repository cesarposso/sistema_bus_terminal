"""Acceso a datos del dominio Pagos ."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.enums import EstadoPago, EstadoReembolso
from app.models.pagos import Pago, Reembolso
from app.repositories.comun import guardar  # noqa: F401 - la usan los servicios



def obtener_pago(db: Session, id_pago: int) -> Pago | None:
    return db.get(Pago, id_pago)


def obtener_pago_para_actualizar(db: Session, id_pago: int) -> Pago | None:
    """Lee el pago con ``SELECT ... FOR UPDATE``.

    En PostgreSQL, otra transacción que pida el mismo pago espera hasta que esta
    termine (commit/rollback). Así dos reembolsos simultáneos no ven el mismo
    saldo. SQLite ignora FOR UPDATE, pero solo deja escribir a uno a la vez.
    """
    consulta = (
        select(Pago)
        .where(Pago.id_pago == id_pago)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    pago = db.scalars(consulta).first()
    if pago is not None:
        db.expire(pago, ["reembolsos"])  # vuelve a leer los reembolsos ya con el bloqueo
    return pago


def listar_pagos_de_compra(db: Session, id_compra: int, id_usuario: int | None = None) -> list[Pago]:
    """Si se da ``id_usuario``, solo devuelve los pagos de ese usuario."""
    # selectinload: los reembolsos de todos los pagos en UNA consulta más (no 1 por pago).
    consulta = select(Pago).where(Pago.id_compra == id_compra).options(selectinload(Pago.reembolsos))
    if id_usuario is not None:
        consulta = consulta.where(Pago.id_usuario == id_usuario)
    return list(db.scalars(consulta.order_by(Pago.id_pago)))


def obtener_pago_activo_de_compra(db: Session, id_compra: int) -> Pago | None:
    """Pago PENDIENTE (en la pasarela) o APROBADO de la compra, si lo hay."""
    consulta = select(Pago).where(
        Pago.id_compra == id_compra,
        Pago.estado.in_((EstadoPago.PENDIENTE, EstadoPago.APROBADO)),
    )
    return db.scalars(consulta).first()


def obtener_reembolso(db: Session, id_reembolso: int) -> Reembolso | None:
    return db.get(Reembolso, id_reembolso)


def obtener_reembolso_para_actualizar(db: Session, id_reembolso: int) -> Reembolso | None:
    consulta = (
        select(Reembolso)
        .where(Reembolso.id_reembolso == id_reembolso)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return db.scalars(consulta).first()


def obtener_reembolso_por_cancelacion(db: Session, id_cancelacion: int) -> Reembolso | None:
    consulta = select(Reembolso).where(Reembolso.id_cancelacion == id_cancelacion)
    return db.scalars(consulta).first()


def contar_rechazos_de_compra(db: Session, id_compra: int) -> int:
    consulta = select(func.count()).where(Pago.id_compra == id_compra, Pago.estado == EstadoPago.RECHAZADO)
    return db.scalar(consulta) or 0


def compras_con_pago_activo(db: Session, ids_compra: list[int]) -> set[int]:
    if not ids_compra:
        return set()
    consulta = select(Pago.id_compra).where(
        Pago.id_compra.in_(ids_compra), Pago.estado.in_((EstadoPago.PENDIENTE, EstadoPago.APROBADO))
    )
    return set(db.scalars(consulta))


def estados_de_reembolso(db: Session, ids_cancelacion: list[int]) -> dict[int, EstadoReembolso]:
    """Una sola consulta para todas las cancelaciones (antes era una por tiquete)."""
    if not ids_cancelacion:
        return {}
    consulta = select(Reembolso.id_cancelacion, Reembolso.estado).where(Reembolso.id_cancelacion.in_(ids_cancelacion))
    return {id_cancelacion: estado for id_cancelacion, estado in db.execute(consulta)}
