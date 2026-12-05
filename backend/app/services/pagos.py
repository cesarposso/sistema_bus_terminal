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

Transacciones (unidad de trabajo):
11. NUNCA se llama a la pasarela con una transacción abierta. Cada cobro o
    reembolso se hace en tres pasos:
    a) transacción 1: se valida y se guarda el registro PENDIENTE -> commit.
       (El PENDIENTE ya "aparta" la compra o el saldo: nadie más puede cobrar
       la misma compra ni reembolsar ese dinero mientras tanto.)
    b) llamada a la pasarela, sin tocar la base.
    c) transacción 2 (corta): se vuelve a leer el registro, se guarda el
       resultado -> commit.
    Si (c) falla, el registro queda PENDIENTE y en el log queda la referencia
    de la pasarela para conciliarlo a mano (o con el webhook de la pasarela
    real). Nunca se pierde la huella de un cobro que sí se hizo.
"""

import logging
from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import confirmar
from app.core.exceptions import NoEncontradoError, ReglaNegocioError, ServicioNoDisponibleError
from app.core.security import UsuarioAutenticado

from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.externos.pasarela_pago import PasarelaPago, RespuestaPasarela
from app.models.pagos import Pago, Reembolso
from app.repositories import pagos as repo
from app.schemas.pagos import PagoCrear

logger = logging.getLogger(__name__)


# ----------------------------------------------------- puerto hacia Ventas
@dataclass(frozen=True)
class CompraPorPagar:
    """Lo único que Pagos necesita saber de una compra de Ventas."""

    id_compra: int
    id_usuario: int  # dueño de la compra
    total: Decimal  # valor calculado por Ventas (precio del viaje x sillas)
    pendiente_de_pago: bool  # False si ya se pagó, se canceló o venció la reserva


class ConsultaCompras(Protocol):
    """Lo que Pagos le pregunta a Ventas. Lo implementa ``services.ventas.ComprasDeVentas``
    y se conecta en ``main.py`` con ``configurar_compras`` (Pagos NO importa Ventas)."""

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None: ...

    def confirmar_compra(self, db: Session, id_compra: int, valor_pagado: Decimal) -> bool:
        """Se llama DENTRO de la transacción que guarda el pago APROBADO (paso c):
        Ventas emite los tiquetes. False = la compra ya no se podía confirmar."""
        ...

    def despues_de_confirmar(self, db: Session, id_compra: int) -> None:
        """Ya confirmado: Ventas manda el correo con los tiquetes."""
        ...


class ComprasNoDisponibles:
    """Se usa si ``main.py`` no conectó Ventas: rechaza todo cobro (HTTP 503)
    en lugar de creerle el valor al cliente."""

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None:
        raise ServicioNoDisponibleError(
            "Todavía no se pueden procesar pagos: falta el dominio Ventas para validar la compra"
        )

    def confirmar_compra(self, db: Session, id_compra: int, valor_pagado: Decimal) -> bool:
        return False

    def despues_de_confirmar(self, db: Session, id_compra: int) -> None:
        return None


_compras: ConsultaCompras = ComprasNoDisponibles()


def configurar_compras(compras: ConsultaCompras) -> None:
    """La llama ``main.py`` (que sí conoce a Ventas) al arrancar."""
    global _compras
    _compras = compras


def get_consulta_compras() -> ConsultaCompras:
    """Dependencia de FastAPI (las pruebas la reemplazan por una falsa)."""
    return _compras


# ------------------------------------------------------------------ pagos
def procesar_pago(
    db: Session,
    pasarela: PasarelaPago,
    compras: ConsultaCompras,
    datos: PagoCrear,
    usuario: UsuarioAutenticado,
) -> Pago:
    compra = compras.obtener_compra(db, datos.id_compra)
    # Misma respuesta si no existe o si es de otro: no se revela qué compras existen.
    if compra is None or compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Compra {datos.id_compra} no encontrada")
    if not compra.pendiente_de_pago:
        raise ReglaNegocioError(
            f"La compra {datos.id_compra} no está pendiente de pago "
            "(ya se pagó, venció la reserva o faltan datos de pasajeros)"
        )
    if repo.obtener_pago_activo_de_compra(db, compra.id_compra):
        raise ReglaNegocioError(f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso")

    pago = Pago(
        id_compra=compra.id_compra,
        id_usuario=usuario.id_usuario,
        valor=compra.total,  # regla 7: el valor sale de Ventas, no del JSON
        metodo=datos.metodo,
        estado=EstadoPago.PENDIENTE,
    )
    # (a) Se guarda y CONFIRMA el PENDIENTE antes de llamar a la pasarela: si llega
    # otro cobro de la misma compra al mismo tiempo, el índice único lo rechaza.
    try:
        repo.guardar(db, pago)
        id_pago, valor, metodo = pago.id_pago, Decimal(pago.valor), MetodoPago(pago.metodo)
        confirmar(db)
    except IntegrityError as error:
        raise ReglaNegocioError(
            f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso"
        ) from error

    # (b) Pasarela, sin transacción abierta (solo se usan variables locales).
    respuesta = _cobrar_en_pasarela(pasarela, id_pago, valor, metodo)

    # (c) Transacción corta para guardar el resultado.
    #     Si se aprobó, Ventas emite los tiquetes en ESTA misma transacción.
    def aplicar() -> Pago:
        pago_actual = repo.obtener_pago_para_actualizar(db, id_pago)
        if respuesta.aprobada and respuesta.referencia:
            pago_actual.confirmar(respuesta.referencia, respuesta.codigo_autorizacion)
            if not compras.confirmar_compra(db, pago_actual.id_compra, valor):
                logger.critical(
                    "CONCILIAR: el pago %s quedó APROBADO (referencia=%s) pero la compra %s ya no se "
                    "pudo confirmar (venció o cambió); hay que devolver el dinero",
                    id_pago, respuesta.referencia, pago_actual.id_compra,
                )
        else:
            pago_actual.rechazar(respuesta.motivo_rechazo or "Rechazado por la pasarela")
        return pago_actual

    resultado = _guardar_resultado(db, aplicar, f"pago {id_pago}", respuesta)
    if resultado.esta_aprobado():
        try:
            compras.despues_de_confirmar(db, resultado.id_compra)  # correo con los tiquetes
        except Exception:
            logger.exception("Falló el aviso posterior al pago %s (el pago sigue APROBADO)", id_pago)
    return resultado


def _cobrar_en_pasarela(
    pasarela: PasarelaPago, id_pago: int, valor: Decimal, metodo: MetodoPago
) -> RespuestaPasarela:
    try:
        return pasarela.cobrar(valor, metodo, referencia_interna=f"PAGO-{id_pago}")
    except Exception:  # la pasarela es externa: cualquier error se trata como rechazo
        logger.exception("Error comunicando con la pasarela para el pago %s", id_pago)
        return RespuestaPasarela(aprobada=False, motivo_rechazo="Error de comunicación con la pasarela")


def _guardar_resultado(db: Session, aplicar, que: str, respuesta: RespuestaPasarela):
    """Paso (c): guarda lo que respondió la pasarela en una transacción corta.

    Si la base falla aquí, la pasarela YA respondió (quizá cobró). El registro
    queda PENDIENTE (sigue apartando la compra o el saldo) y se deja la
    referencia en el log para conciliar; al cliente se le responde 503.
    """
    try:
        resultado = aplicar()
        confirmar(db)
    except SQLAlchemyError as error:
        logger.critical(
            "CONCILIAR: la pasarela respondió para el %s (aprobada=%s, referencia=%s) "
            "pero no se pudo guardar el resultado; quedó PENDIENTE",
            que, respuesta.aprobada, respuesta.referencia,
        )
        raise ServicioNoDisponibleError(
            "La operación quedó en verificación. Consulta su estado en unos minutos"
        ) from error
    db.refresh(resultado)
    return resultado


def _puede_ver(pago: Pago, usuario: UsuarioAutenticado) -> bool:
    return usuario.es_administrador() or pago.id_usuario == usuario.id_usuario


def obtener_pago(db: Session, id_pago: int, usuario: UsuarioAutenticado) -> Pago:
    pago = repo.obtener_pago(db, id_pago)
    # Un pago ajeno responde 404 (no 403) para no confirmar que ese id existe.
    if pago is None or not _puede_ver(pago, usuario):
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    return pago


def listar_pagos_de_compra(db: Session, id_compra: int, usuario: UsuarioAutenticado) -> list[Pago]:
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
    # (a) El reembolso PENDIENTE ya descuenta del saldo: se confirma y se suelta
    # el bloqueo del pago antes de ir a la pasarela.
    try:
        repo.guardar(db, reembolso)
        datos = (reembolso.id_reembolso, pago.referencia_pasarela or "", Decimal(valor))
        confirmar(db)
    except IntegrityError as error:  # otra petición registró la misma cancelación
        raise ReglaNegocioError(f"La cancelación {id_cancelacion} ya tiene un reembolso") from error

    return _reembolsar_y_guardar(db, pasarela, *datos)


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

    reembolso.estado = EstadoReembolso.PENDIENTE  # vuelve a apartar el saldo
    datos = (reembolso.id_reembolso, pago.referencia_pasarela or "", Decimal(reembolso.valor))
    confirmar(db)
    return _reembolsar_y_guardar(db, pasarela, *datos)


def obtener_reembolso(db: Session, id_reembolso: int, usuario: UsuarioAutenticado) -> Reembolso:
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None or not _puede_ver(reembolso.pago, usuario):
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    return reembolso


def _reembolsar_y_guardar(
    db: Session, pasarela: PasarelaPago, id_reembolso: int, referencia_pago: str, valor: Decimal
) -> Reembolso:
    # (b) Pasarela, sin transacción abierta.
    try:
        respuesta = pasarela.reembolsar(referencia_pago, valor)
    except Exception:
        logger.exception("Error comunicando con la pasarela para el reembolso %s", id_reembolso)
        respuesta = RespuestaPasarela(aprobada=False, motivo_rechazo="Error de comunicación con la pasarela")

    # (c) Transacción corta para guardar el resultado.
    def aplicar() -> Reembolso:
        reembolso = repo.obtener_reembolso(db, id_reembolso)
        if respuesta.aprobada and respuesta.referencia:
            reembolso.marcar_procesado(respuesta.referencia)
        else:
            reembolso.marcar_fallido(respuesta.motivo_rechazo or "Rechazado por la pasarela")
        return reembolso

    return _guardar_resultado(db, aplicar, f"reembolso {id_reembolso}", respuesta)
