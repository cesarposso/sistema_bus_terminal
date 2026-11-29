"""Acceso a datos del dominio Pagos ."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.enums import EstadoPago
from app.models.pagos import Pago, Reembolso


def guardar(db: Session, entidad: Pago | Reembolso) -> None:
    db.add(entidad)
    db.flush()  # asigna el id sin cerrar la transacción


def obtener_pago(db: Session, id_pago: int) -> Pago | None:
    return db.get(Pago, id_pago)


def listar_pagos_de_compra(db: Session, id_compra: int) -> list[Pago]:
    consulta = select(Pago).where(Pago.id_compra == id_compra).order_by(Pago.id_pago)
    return list(db.scalars(consulta))


def obtener_pago_aprobado_de_compra(db: Session, id_compra: int) -> Pago | None:
    consulta = select(Pago).where(Pago.id_compra == id_compra, Pago.estado == EstadoPago.APROBADO)
    return db.scalars(consulta).first()


def obtener_reembolso(db: Session, id_reembolso: int) -> Reembolso | None:
    return db.get(Reembolso, id_reembolso)


def obtener_reembolso_por_cancelacion(db: Session, id_cancelacion: int) -> Reembolso | None:
    consulta = select(Reembolso).where(Reembolso.id_cancelacion == id_cancelacion)
    return db.scalars(consulta).first()
