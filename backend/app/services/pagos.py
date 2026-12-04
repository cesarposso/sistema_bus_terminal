"""Reglas de negocio del dominio Pagos.

Reglas implementadas:
1. Una compra puede tener varios intentos de pago, pero solo uno APROBADO.
2. Si la pasarela falla o rechaza, el pago queda RECHAZADO con su motivo.
3. Solo se reembolsa un pago APROBADO.
4. Una cancelación genera como máximo un reembolso (UK id_cancelacion).
5. La suma de reembolsos no puede superar el valor pagado.
6. Si la pasarela no puede devolver el dinero, el reembolso queda FALLIDO y
   no descuenta saldo, así se puede volver a intentar.

Reglas de seguridad (auditoría de diciembre):
7. El valor a cobrar NUNCA viene del cliente: sale de la compra guardada en
   Ventas (ver ``ConsultaCompras``). Así nadie paga $0,01 por un tiquete.
8. Solo el dueño de la compra la puede pagar, y cada quien ve solo sus pagos.
9. Contra cobros dobles al mismo tiempo: índice único parcial
   ``uq_pagos_compra_activa`` (un solo pago PENDIENTE/APROBADO por compra).
10. Contra reembolsar más del 100 % con peticiones simultáneas: el pago se
    bloquea con ``SELECT ... FOR UPDATE`` mientras se revisa el saldo.
"""

import logging
from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.externos.pasarela_pago import PasarelaPago
from app.models.identidad import Usuario
from app.models.pagos import Pago, Reembolso
from app.repositories import pagos as repo
from app.schemas.pagos import PagoCrear

logger = logging.getLogger(__name__)


class NoEncontradoError(Exception):
    """El recurso pedido no existe o no es de quien lo pide (-> HTTP 404)."""


class ReglaNegocioError(Exception):
    """La operación viola una regla de negocio (-> HTTP 409)."""


class ServicioNoDisponibleError(Exception):
    """Falta un dominio o un sistema externo para poder operar (-> HTTP 503)."""


# ----------------------------------------------------- puerto hacia Ventas
@dataclass(frozen=True)
class CompraPorPagar:
    """Lo único que Pagos necesita saber de una compra de Ventas."""

    id_compra: int
    id_usuario: int  # dueño de la compra
    total: Decimal  # valor calculado por Ventas (precio del viaje x sillas)
    pendiente_de_pago: bool  # False si ya se pagó, se canceló o venció la reserva


class ConsultaCompras(Protocol):
    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None: ...


class ComprasNoDisponibles:
    """Implementación provisional mientras NO exista el dominio Ventas.

    Rechaza todo cobro (HTTP 503) en lugar de creerle el valor al cliente.
    Cuando Ventas exista, se crea una clase que lea la compra de la base
    (ver docs/SEGURIDAD.md) y se devuelve en ``get_consulta_compras``.
    """

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None:
        raise ServicioNoDisponibleError(
            "Todavía no se pueden procesar pagos: falta el dominio Ventas para validar la compra"
        )


def get_consulta_compras() -> ConsultaCompras:
    """Dependencia de FastAPI (las pruebas la reemplazan por una falsa)."""
    return ComprasNoDisponibles()


# ------------------------------------------------------------------ pagos
def procesar_pago(
    db: Session,
    pasarela: PasarelaPago,
    compras: ConsultaCompras,
    datos: PagoCrear,
    usuario: Usuario,
) -> Pago:
    compra = compras.obtener_compra(db, datos.id_compra)
    # Misma respuesta si no existe o si es de otro: no se revela qué compras existen.
    if compra is None or compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Compra {datos.id_compra} no encontrada")
    if not compra.pendiente_de_pago:
        raise ReglaNegocioError(f"La compra {datos.id_compra} no está pendiente de pago")
    if repo.obtener_pago_activo_de_compra(db, compra.id_compra):
        raise ReglaNegocioError(f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso")

    pago = Pago(
        id_compra=compra.id_compra,
        id_usuario=usuario.id_usuario,
        valor=compra.total,  # regla 7: el valor sale de Ventas, no del JSON
        metodo=datos.metodo,
        estado=EstadoPago.PENDIENTE,
    )
    # Se guarda PENDIENTE antes de llamar a la pasarela: si llega otro cobro de la
    # misma compra al mismo tiempo, el índice único lo rechaza y no se cobra dos veces.
    try:
        repo.guardar(db, pago)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise ReglaNegocioError(
            f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso"
        ) from error

    _cobrar_en_pasarela(pasarela, pago)
    db.commit()
    db.refresh(pago)
    return pago


def _cobrar_en_pasarela(pasarela: PasarelaPago, pago: Pago) -> None:
    try:
        respuesta = pasarela.cobrar(pago.valor, MetodoPago(pago.metodo), referencia_interna=f"PAGO-{pago.id_pago}")
    except Exception:  # la pasarela es externa: cualquier error se trata como rechazo
        logger.exception("Error comunicando con la pasarela para el pago %s", pago.id_pago)
        pago.rechazar("Error de comunicación con la pasarela")
        return
    if respuesta.aprobada and respuesta.referencia:
        pago.confirmar(respuesta.referencia, respuesta.codigo_autorizacion)
    else:
        pago.rechazar(respuesta.motivo_rechazo or "Rechazado por la pasarela")


def _puede_ver(pago: Pago, usuario: Usuario) -> bool:
    return usuario.es_administrador() or pago.id_usuario == usuario.id_usuario


def obtener_pago(db: Session, id_pago: int, usuario: Usuario) -> Pago:
    pago = repo.obtener_pago(db, id_pago)
    # Un pago ajeno responde 404 (no 403) para no confirmar que ese id existe.
    if pago is None or not _puede_ver(pago, usuario):
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    return pago


def listar_pagos_de_compra(db: Session, id_compra: int, usuario: Usuario) -> list[Pago]:
    id_dueno = None if usuario.es_administrador() else usuario.id_usuario
    return repo.listar_pagos_de_compra(db, id_compra, id_dueno)


# ------------------------------------------------------------- reembolsos
def solicitar_reembolso(
    db: Session, pasarela: PasarelaPago, id_pago: int, id_cancelacion: int, valor: Decimal
) -> Reembolso:
    """Devuelve dinero de un pago aprobado.

    USO INTERNO: la llama el servicio de Ventas al registrar una cancelación
    (con el valor que calcula la política de cancelación). NO tiene endpoint
    HTTP, así ningún cliente puede pedir reembolsos inventados.
    """
    if valor <= 0:
        raise ReglaNegocioError("El valor del reembolso debe ser mayor que cero")
    pago = repo.obtener_pago_para_actualizar(db, id_pago)  # bloquea la fila (regla 10)
    if pago is None:
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    if not pago.esta_aprobado():
        raise ReglaNegocioError("Solo se puede reembolsar un pago aprobado")
    if repo.obtener_reembolso_por_cancelacion(db, id_cancelacion):
        raise ReglaNegocioError(f"La cancelación {id_cancelacion} ya tiene un reembolso")
    saldo = pago.saldo_reembolsable()
    if valor > saldo:
        raise ReglaNegocioError(f"El valor supera el saldo reembolsable ({saldo})")

    reembolso = Reembolso(id_pago=pago.id_pago, id_cancelacion=id_cancelacion, valor=valor)
    pago.reembolsos.append(reembolso)
    try:
        repo.guardar(db, reembolso)
    except IntegrityError as error:  # otra petición registró la misma cancelación
        db.rollback()
        raise ReglaNegocioError(f"La cancelación {id_cancelacion} ya tiene un reembolso") from error
    _enviar_a_pasarela(pasarela, pago, reembolso)

    db.commit()
    db.refresh(reembolso)
    return reembolso


def reintentar_reembolso(db: Session, pasarela: PasarelaPago, id_reembolso: int) -> Reembolso:
    """Vuelve a enviar un reembolso FALLIDO (solo administradores)."""
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None:
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    pago = repo.obtener_pago_para_actualizar(db, reembolso.id_pago)  # bloquea la fila
    db.refresh(reembolso)  # estado actual, ya con el pago bloqueado
    if reembolso.estado != EstadoReembolso.FALLIDO:
        raise ReglaNegocioError("Solo se puede reintentar un reembolso FALLIDO")
    saldo_sin_este = pago.saldo_reembolsable()  # los FALLIDOS no restan
    if reembolso.valor > saldo_sin_este:
        raise ReglaNegocioError(f"El valor supera el saldo reembolsable ({saldo_sin_este})")

    reembolso.estado = EstadoReembolso.PENDIENTE
    _enviar_a_pasarela(pasarela, pago, reembolso)
    db.commit()
    db.refresh(reembolso)
    return reembolso


def obtener_reembolso(db: Session, id_reembolso: int, usuario: Usuario) -> Reembolso:
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None or not _puede_ver(reembolso.pago, usuario):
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
