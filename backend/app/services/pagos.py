"""Reglas de negocio del dominio Pagos.

Reglas implementadas:
1. Una compra puede tener varios intentos de pago, pero solo uno APROBADO.
2. Si la pasarela falla o rechaza, el pago queda RECHAZADO con su motivo.
3. Solo se reembolsa un pago APROBADO.
4. Una cancelación genera como máximo un reembolso (UK id_cancelacion).
5. La suma de reembolsos no puede superar el valor pagado.
6. Si la pasarela no puede devolver el dinero, el reembolso queda FALLIDO y
   no descuenta saldo, así se puede volver a intentar.
"""

import logging
from decimal import Decimal

from sqlalchemy.orm import Session

from app.externos.pasarela_pago import PasarelaPago
from app.enums import EstadoReembolso
from app.models.pagos import Pago, Reembolso
from app.repositories import pagos as repo
from app.schemas.pagos import PagoCrear, ReembolsoCrear

logger = logging.getLogger(__name__)


class NoEncontradoError(Exception):
    """El recurso pedido no existe (-> HTTP 404)."""


class ReglaNegocioError(Exception):
    """La operación viola una regla de negocio (-> HTTP 409)."""


def procesar_pago(db: Session, pasarela: PasarelaPago, datos: PagoCrear) -> Pago:
    if repo.obtener_pago_aprobado_de_compra(db, datos.id_compra):
        raise ReglaNegocioError(f"La compra {datos.id_compra} ya tiene un pago aprobado")

    pago = Pago(id_compra=datos.id_compra, valor=datos.valor, metodo=datos.metodo)
    repo.guardar(db, pago)

    try:
        respuesta = pasarela.cobrar(pago.valor, pago.metodo, referencia_interna=f"PAGO-{pago.id_pago}")
    except Exception:  # la pasarela es externa: cualquier error se trata como rechazo
        logger.exception("Error comunicando con la pasarela para el pago %s", pago.id_pago)
        pago.rechazar("Error de comunicación con la pasarela")
    else:
        if respuesta.aprobada and respuesta.referencia:
            pago.confirmar(respuesta.referencia, respuesta.codigo_autorizacion)
        else:
            pago.rechazar(respuesta.motivo_rechazo or "Rechazado por la pasarela")

    db.commit()
    db.refresh(pago)
    return pago


def obtener_pago(db: Session, id_pago: int) -> Pago:
    pago = repo.obtener_pago(db, id_pago)
    if pago is None:
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    return pago


def listar_pagos_de_compra(db: Session, id_compra: int) -> list[Pago]:
    return repo.listar_pagos_de_compra(db, id_compra)


def solicitar_reembolso(db: Session, pasarela: PasarelaPago, id_pago: int, datos: ReembolsoCrear) -> Reembolso:
    pago = obtener_pago(db, id_pago)
    if not pago.esta_aprobado():
        raise ReglaNegocioError("Solo se puede reembolsar un pago aprobado")
    if repo.obtener_reembolso_por_cancelacion(db, datos.id_cancelacion):
        raise ReglaNegocioError(f"La cancelación {datos.id_cancelacion} ya tiene un reembolso")
    saldo = pago.saldo_reembolsable()
    if datos.valor > saldo:
        raise ReglaNegocioError(f"El valor supera el saldo reembolsable ({saldo})")

    reembolso = Reembolso(id_pago=pago.id_pago, id_cancelacion=datos.id_cancelacion, valor=datos.valor)
    pago.reembolsos.append(reembolso)
    repo.guardar(db, reembolso)
    _enviar_a_pasarela(pasarela, pago, reembolso)

    db.commit()
    db.refresh(reembolso)
    return reembolso


def reintentar_reembolso(db: Session, pasarela: PasarelaPago, id_reembolso: int) -> Reembolso:
    reembolso = obtener_reembolso(db, id_reembolso)
    if reembolso.estado != EstadoReembolso.FALLIDO:
        raise ReglaNegocioError("Solo se puede reintentar un reembolso FALLIDO")
    pago = reembolso.pago
    saldo_sin_este = pago.saldo_reembolsable()  # los FALLIDOS no restan
    if reembolso.valor > saldo_sin_este:
        raise ReglaNegocioError(f"El valor supera el saldo reembolsable ({saldo_sin_este})")

    reembolso.estado = EstadoReembolso.PENDIENTE
    _enviar_a_pasarela(pasarela, pago, reembolso)
    db.commit()
    db.refresh(reembolso)
    return reembolso


def obtener_reembolso(db: Session, id_reembolso: int) -> Reembolso:
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None:
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    return reembolso


def _enviar_a_pasarela(pasarela: PasarelaPago, pago: Pago, reembolso: Reembolso) -> None:
    try:
        respuesta = pasarela.reembolsar(pago.referencia_pasarela or "", Decimal(reembolso.valor))
    except Exception:
        logger.exception("Error comunicando con la pasarela para el reembolso %s", reembolso.id_reembolso)
        reembolso.marcar_fallido("Error de comunicación con la pasarela")
        return
    if respuesta.aprobada and respuesta.referencia:
        reembolso.marcar_procesado(respuesta.referencia)
    else:
        reembolso.marcar_fallido(respuesta.motivo_rechazo or "Rechazado por la pasarela")
