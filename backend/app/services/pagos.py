"""Reglas de negocio del dominio Pagos.

Reglas implementadas:
1. Una compra puede tener varios intentos de pago, pero solo uno APROBADO.
2. Si la pasarela RECHAZA (respuesta definitiva), el pago queda RECHAZADO con su
   motivo. Máximo ``MAX_RECHAZOS_POR_COMPRA`` rechazos por compra.
3. Solo se reembolsa un pago APROBADO.
4. Una cancelación genera como máximo un reembolso (UK id_cancelacion).
5. La suma de reembolsos no puede superar el valor pagado.
6. Si la pasarela RECHAZA un reembolso, queda FALLIDO y no descuenta saldo, así
   se puede volver a intentar (con una referencia interna nueva).

Reglas de seguridad:
7. El valor a cobrar NUNCA viene del cliente: sale de la compra guardada en
   Ventas (``ConsultaCompras``), que además queda BLOQUEADA mientras se crea el
   pago: nadie le quita sillas a mitad del cobro.
8. Solo el dueño de la compra la puede pagar, y cada quien ve solo sus pagos.
9. Contra cobros dobles al mismo tiempo: índice único parcial
   ``uq_pagos_compra_activa`` (un solo pago PENDIENTE/APROBADO por compra).
10. Contra reembolsar más del 100 % con peticiones simultáneas: el pago se
    bloquea con ``SELECT ... FOR UPDATE`` mientras se revisa el saldo.

Transacciones (unidad de trabajo, docs/TRANSACCIONES.md):
11. NUNCA se llama a la pasarela con una transacción abierta. Cada cobro o
    reembolso se hace en tres pasos:
    a) transacción 1: se valida y se guarda el registro PENDIENTE -> commit.
    b) llamada a la pasarela con una referencia interna única (``PAGO-15``,
       ``REEMBOLSO-3-1``) que la pasarela usa como clave de idempotencia.
    c) transacción 2 (corta): se guarda el resultado -> commit.
12. Si la pasarela NO RESPONDE (timeout, red caída), NO se marca rechazado:
    el cobro pudo haberse hecho. El registro queda PENDIENTE (sigue apartando la
    compra o el saldo), se deja ``CONCILIAR`` en el log y el administrador lo
    resuelve con ``conciliar_pago`` / ``conciliar_reembolso``, que preguntan a
    la pasarela por la referencia interna. Así un timeout nunca termina en un
    segundo cobro o un segundo reembolso.
13. Si la pasarela aprueba pero la compra ya no se puede confirmar (el viaje
    salió o se canceló, la reserva venció), se devuelve el dinero completo
    de inmediato (reembolso sin cancelación) y al cliente se le responde 409.
"""

import logging
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal
from typing import Protocol

from fastapi import BackgroundTasks
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import confirmar
from app.core.exceptions import NoEncontradoError, ReglaNegocioError, ServicioNoDisponibleError
from app.core.security import UsuarioAutenticado
from app.core.tiempo import a_utc, ahora_utc
from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.externos.pasarela_pago import PasarelaPago, RespuestaPasarela
from app.models.pagos import Pago, Reembolso
from app.repositories import pagos as repo
from app.schemas.pagos import PagoCrear

logger = logging.getLogger(__name__)

MAX_RECHAZOS_POR_COMPRA = 5
# Un PENDIENTE más nuevo que esto puede seguir en camino (paso b): no se concilia.
ESPERA_ANTES_DE_CONCILIAR = timedelta(minutes=5)
MENSAJE_EN_VERIFICACION = "La operación quedó en verificación. Consulta su estado en unos minutos"


# ----------------------------------------------------- puerto hacia Ventas
@dataclass(frozen=True)
class CompraPorPagar:
    """Lo único que Pagos necesita saber de una compra de Ventas."""

    id_compra: int
    id_usuario: int  # dueño de la compra
    total: Decimal  # valor calculado por Ventas (precio del viaje x sillas)
    pendiente_de_pago: bool  # False si ya se pagó, se canceló o venció la reserva


class ConsultaCompras(Protocol):
    """Lo que Pagos le pregunta a Ventas. Lo implementa ``services.ventas_puertos.ComprasDeVentas``
    y se conecta en ``main.py`` con ``app.dependency_overrides`` (Pagos NO importa Ventas)."""

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None:
        """Debe BLOQUEAR la compra (``FOR UPDATE``) hasta el commit del paso (a):
        así no se le quitan sillas entre leer el total y guardar el pago."""
        ...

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


def get_consulta_compras() -> ConsultaCompras:
    """Dependencia de FastAPI (``main.py`` y las pruebas la reemplazan por su implementación)."""
    return ComprasNoDisponibles()


# ------------------------------------------------------------------ pagos
def procesar_pago(
    db: Session,
    pasarela: PasarelaPago,
    compras: ConsultaCompras,
    datos: PagoCrear,
    usuario: UsuarioAutenticado,
    tareas: BackgroundTasks | None = None,
) -> Pago:
    """``tareas``: si llega, el correo con los tiquetes sale en segundo plano
    (la respuesta no espera al servidor SMTP)."""
    compra = compras.obtener_compra(db, datos.id_compra)  # queda bloqueada (regla 7)
    # Misma respuesta si no existe o si es de otro: no se revela qué compras existen.
    if compra is None or compra.id_usuario != usuario.id_usuario:
        db.rollback()
        raise NoEncontradoError(f"Compra {datos.id_compra} no encontrada")
    if not compra.pendiente_de_pago:
        db.rollback()
        raise ReglaNegocioError(
            f"La compra {datos.id_compra} no se puede pagar: ya se pagó, venció la reserva, "
            "el viaje ya no está a la venta o faltan datos de pasajeros"
        )
    if repo.obtener_pago_activo_de_compra(db, compra.id_compra):
        db.rollback()
        raise ReglaNegocioError(f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso")
    if repo.contar_rechazos_de_compra(db, compra.id_compra) >= MAX_RECHAZOS_POR_COMPRA:
        db.rollback()
        raise ReglaNegocioError("Se alcanzó el máximo de intentos de pago para esta compra")

    pago = Pago(
        id_compra=compra.id_compra,
        id_usuario=usuario.id_usuario,
        valor=compra.total,  # regla 7: el valor sale de Ventas, no del JSON
        metodo=datos.metodo,
        estado=EstadoPago.PENDIENTE,
    )
    # (a) Se guarda y CONFIRMA el PENDIENTE antes de llamar a la pasarela.
    try:
        repo.guardar(db, pago)
        id_pago, valor, metodo = pago.id_pago, Decimal(pago.valor), MetodoPago(pago.metodo)
        confirmar(db)
    except IntegrityError as error:
        db.rollback()
        raise ReglaNegocioError(
            f"La compra {compra.id_compra} ya tiene un pago aprobado o en proceso"
        ) from error

    # (b) Pasarela, sin transacción abierta.
    try:
        respuesta = pasarela.cobrar(valor, metodo, referencia_interna=referencia_de_pago(id_pago))
    except Exception as error:  # regla 12: no se sabe si cobró
        logger.critical(
            "CONCILIAR: la pasarela no respondió al cobrar el pago %s (%s); quedó PENDIENTE",
            id_pago, type(error).__name__,
        )
        raise ServicioNoDisponibleError(MENSAJE_EN_VERIFICACION) from error

    # (c) Transacción corta para guardar el resultado.
    resultado, compra_confirmada, ya_reembolsado, cobro_tardio, id_reembolso_pendiente = _aplicar_respuesta_de_cobro(
        db, compras, id_pago, respuesta
    )
    if cobro_tardio:
        devuelto = _devolver_cobro_tardio(
            db, pasarela, resultado, respuesta.referencia or "", id_reembolso=id_reembolso_pendiente
        )
        detalle_devolucion = (
            "Se devolvió el dinero completo" if devuelto else "La devolución quedó en proceso de verificación"
        )
        raise ReglaNegocioError(
            f"El cobro tardío llegó cuando el pago ya había sido conciliado como rechazado. {detalle_devolucion}"
        )
    if resultado.esta_aprobado():
        if ya_reembolsado:
            raise ReglaNegocioError("El pago ya había sido conciliado y devuelto porque la compra no era válida")
        if not compra_confirmada:
            devuelto = _devolver_pago_completo(
                db, pasarela, resultado.id_pago, id_reembolso=id_reembolso_pendiente
            )  # regla 13
            detalle_devolucion = (
                "Se devolvió el dinero completo" if devuelto else "La devolución quedó en proceso de verificación"
            )
            raise ReglaNegocioError(
                "El pago se aprobó, pero la compra ya no era válida (venció la reserva o el viaje "
                f"ya no está a la venta). {detalle_devolucion}"
            )
        _avisar_compra_confirmada(db, compras, resultado, tareas)
    return resultado


def referencia_de_pago(id_pago: int) -> str:
    return f"PAGO-{id_pago}"


def referencia_de_reembolso(reembolso: Reembolso) -> str:
    # El número de intento cambia la clave: un reintento después de un rechazo
    # definitivo es una operación nueva para la pasarela.
    return f"REEMBOLSO-{reembolso.id_reembolso}-{reembolso.intentos}"


def _aplicar_respuesta_de_cobro(
    db: Session, compras: ConsultaCompras, id_pago: int, respuesta: RespuestaPasarela
) -> tuple[Pago, bool, bool, bool, int | None]:
    """Paso (c). Si se aprobó, Ventas emite los tiquetes en ESTA transacción."""
    estado: dict = {
        "confirmada": False,
        "ya_reembolsado": False,
        "cobro_tardio": False,
        "reembolso": None,
    }

    def aplicar() -> Pago:
        pago = repo.obtener_pago_para_actualizar(db, id_pago)
        if pago.estado != EstadoPago.PENDIENTE:
            # Lo concilió el administrador mientras la pasarela contestaba.
            logger.critical(
                "CONCILIAR: la pasarela respondió (aprobada=%s) para el pago %s, que ya estaba %s",
                respuesta.aprobada, id_pago, pago.estado.value,
            )
            if pago.estado == EstadoPago.APROBADO:
                ya_devuelto = any(r.id_cancelacion is None for r in pago.reembolsos)
                estado["ya_reembolsado"] = ya_devuelto
                estado["confirmada"] = not ya_devuelto
            elif pago.estado == EstadoPago.RECHAZADO and respuesta.aprobada and respuesta.referencia:
                estado["cobro_tardio"] = True
                if pago.referencia_pasarela is None:
                    pago.referencia_pasarela = respuesta.referencia
                if not any(r.id_cancelacion is None for r in pago.reembolsos):
                    reembolso = Reembolso(id_pago=pago.id_pago, id_cancelacion=None, valor=Decimal(pago.valor))
                    pago.reembolsos.append(reembolso)
                    repo.guardar(db, reembolso)
                    estado["reembolso"] = reembolso
            return pago
        if respuesta.aprobada and respuesta.referencia:
            pago.confirmar(respuesta.referencia, respuesta.codigo_autorizacion)
            confirmada = compras.confirmar_compra(db, pago.id_compra, Decimal(pago.valor))
            estado["confirmada"] = confirmada
            if not confirmada:
                # Aparta el reembolso completo en la misma transacción para cerrar carreras
                # y garantizar recuperación ante fallos de pasarela.
                reembolso = Reembolso(id_pago=pago.id_pago, id_cancelacion=None, valor=Decimal(pago.valor))
                pago.reembolsos.append(reembolso)
                repo.guardar(db, reembolso)
                estado["reembolso"] = reembolso
        else:
            pago.rechazar(respuesta.motivo_rechazo or "Rechazado por la pasarela")
        return pago

    pago = _guardar_resultado(db, aplicar, f"pago {id_pago}", respuesta)
    reembolso = estado["reembolso"]
    return (
        pago,
        estado["confirmada"],
        estado["ya_reembolsado"],
        estado["cobro_tardio"],
        reembolso.id_reembolso if reembolso is not None else None,
    )


def _avisar_compra_confirmada(
    db: Session, compras: ConsultaCompras, pago: Pago, tareas: BackgroundTasks | None = None
) -> None:
    if tareas is not None:
        tareas.add_task(_avisar_en_segundo_plano, db.get_bind(), compras, pago.id_pago, pago.id_compra)
        return
    _avisar(db, compras, pago.id_pago, pago.id_compra)


def _avisar_en_segundo_plano(conexion, compras: ConsultaCompras, id_pago: int, id_compra: int) -> None:
    # Sesión propia: la de la petición ya se cerró cuando corre esta tarea.
    with Session(bind=conexion) as db:
        _avisar(db, compras, id_pago, id_compra)


def _avisar(db: Session, compras: ConsultaCompras, id_pago: int, id_compra: int) -> None:
    try:
        compras.despues_de_confirmar(db, id_compra)  # correo con los tiquetes
    except Exception:
        logger.exception("Falló el aviso posterior al pago %s (el pago sigue APROBADO)", id_pago)


def _devolver_cobro_tardio(
    db: Session,
    pasarela: PasarelaPago,
    pago: Pago,
    referencia_pasarela: str,
    id_reembolso: int | None = None,
) -> bool:
    """Devuelve en pasarela un cobro aprobado cuando el pago ya había sido conciliado como RECHAZADO."""
    ref_interna = f"REEMBOLSO-TARDIO-{pago.id_pago}"
    try:
        if id_reembolso is not None:
            reembolso = _reembolsar_y_guardar(
                db, pasarela, id_reembolso, referencia_pasarela, Decimal(pago.valor), ref_interna, 1
            )
            return reembolso.estado == EstadoReembolso.PROCESADO
        respuesta = pasarela.reembolsar(
            referencia_pasarela,
            Decimal(pago.valor),
            referencia_interna=ref_interna,
        )
        return bool(respuesta.aprobada and respuesta.referencia)
    except Exception:
        db.rollback()
        logger.critical(
            "CONCILIAR: no se pudo devolver el cobro tardío del pago %s (referencia=%s)",
            pago.id_pago, referencia_pasarela, exc_info=True,
        )
        return False


def _devolver_pago_completo(
    db: Session, pasarela: PasarelaPago, id_pago: int, id_reembolso: int | None = None
) -> bool:
    """Regla 13: se cobró una compra que ya no existe como tal. Se devuelve todo."""
    logger.warning("El pago %s se aprobó para una compra que ya no se podía confirmar: se devuelve", id_pago)
    try:
        pago = repo.obtener_pago(db, id_pago)
        if pago is None:
            return False
        if id_reembolso is not None:
            reembolso = _reembolsar_y_guardar(
                db,
                pasarela,
                id_reembolso,
                pago.referencia_pasarela or "",
                Decimal(pago.valor),
                f"REEMBOLSO-{id_reembolso}-1",
                1,
            )
            return reembolso.estado == EstadoReembolso.PROCESADO
        saldo = pago.saldo_reembolsable()
        if saldo <= 0:
            return True
        reembolso = solicitar_reembolso(db, pasarela, id_pago, None, saldo)
        return reembolso.estado == EstadoReembolso.PROCESADO
    except Exception:
        db.rollback()
        logger.critical("CONCILIAR: no se pudo devolver el pago %s de una compra no confirmada", id_pago, exc_info=True)
        return False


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
        db.rollback()
        logger.critical(
            "CONCILIAR: la pasarela respondió para el %s (aprobada=%s, referencia=%s) "
            "pero no se pudo guardar el resultado; quedó PENDIENTE",
            que, respuesta.aprobada, respuesta.referencia,
        )
        raise ServicioNoDisponibleError(MENSAJE_EN_VERIFICACION) from error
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


# ------------------------------------------- API interna para Ventas
# Ventas NO lee las tablas de Pagos: usa estas funciones.
def pago_aprobado_de_compra(db: Session, id_compra: int) -> int | None:
    """Id del pago APROBADO de la compra (para reembolsar), o None."""
    pago = repo.obtener_pago_activo_de_compra(db, id_compra)
    return pago.id_pago if pago is not None and pago.esta_aprobado() else None


def compras_con_pago_activo(db: Session, ids_compra: list[int]) -> set[int]:
    """De esas compras, cuáles tienen un pago PENDIENTE o APROBADO."""
    return repo.compras_con_pago_activo(db, ids_compra)


def estados_de_reembolso(db: Session, ids_cancelacion: list[int]) -> dict[int, EstadoReembolso]:
    """Estado del reembolso de cada cancelación (las que no tienen, no aparecen)."""
    return repo.estados_de_reembolso(db, ids_cancelacion)


# ------------------------------------------------------------- reembolsos
def solicitar_reembolso(
    db: Session, pasarela: PasarelaPago, id_pago: int, id_cancelacion: int | None, valor: Decimal
) -> Reembolso:
    """Devuelve dinero de un pago aprobado.

    USO INTERNO: la llama Ventas al registrar una cancelación (con el valor de
    la política de cancelación), o Pagos mismo con ``id_cancelacion=None`` para
    devolver un pago completo (regla 13). NO tiene endpoint HTTP, así ningún
    cliente puede pedir reembolsos inventados.

    Si la pasarela no responde, devuelve el reembolso PENDIENTE (regla 12).
    """
    if valor <= 0:
        raise ReglaNegocioError("El valor del reembolso debe ser mayor que cero")
    pago = repo.obtener_pago_para_actualizar(db, id_pago)  # bloquea la fila (regla 10)
    if pago is None:
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    if not pago.esta_aprobado():
        raise ReglaNegocioError("Solo se puede reembolsar un pago aprobado")
    if id_cancelacion is not None and repo.obtener_reembolso_por_cancelacion(db, id_cancelacion):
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
        datos = (
            reembolso.id_reembolso,
            pago.referencia_pasarela or "",
            Decimal(valor),
            referencia_de_reembolso(reembolso),
            reembolso.intentos,
        )
        confirmar(db)
    except IntegrityError as error:  # otra petición registró la misma cancelación
        db.rollback()
        raise ReglaNegocioError(f"La cancelación {id_cancelacion} ya tiene un reembolso") from error

    return _reembolsar_y_guardar(db, pasarela, *datos)


def reintentar_reembolso(db: Session, pasarela: PasarelaPago, id_reembolso: int) -> Reembolso:
    """Vuelve a enviar un reembolso FALLIDO (solo administradores)."""
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None:
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    pago = repo.obtener_pago_para_actualizar(db, reembolso.id_pago)  # bloquea la fila
    reembolso = repo.obtener_reembolso_para_actualizar(db, id_reembolso)
    if reembolso.estado != EstadoReembolso.FALLIDO:
        raise ReglaNegocioError("Solo se puede reintentar un reembolso FALLIDO")
    saldo_sin_este = pago.saldo_reembolsable()  # los FALLIDOS no restan
    if reembolso.valor > saldo_sin_este:
        raise ReglaNegocioError(f"El valor supera el saldo reembolsable ({saldo_sin_este})")

    reembolso.estado = EstadoReembolso.PENDIENTE  # vuelve a apartar el saldo
    reembolso.fecha_solicitud = ahora_utc()  # reinicia la ventana antes de permitir conciliar
    reembolso.intentos += 1  # referencia interna nueva: el intento anterior fue rechazado
    datos = (
        reembolso.id_reembolso,
        pago.referencia_pasarela or "",
        Decimal(reembolso.valor),
        referencia_de_reembolso(reembolso),
        reembolso.intentos,
    )
    confirmar(db)
    return _reembolsar_y_guardar(db, pasarela, *datos)


def obtener_reembolso(db: Session, id_reembolso: int, usuario: UsuarioAutenticado) -> Reembolso:
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None or not _puede_ver(reembolso.pago, usuario):
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    return reembolso


def _reembolsar_y_guardar(
    db: Session,
    pasarela: PasarelaPago,
    id_reembolso: int,
    referencia_pago: str,
    valor: Decimal,
    referencia_interna: str,
    intento_esperado: int,
) -> Reembolso:
    # (b) Pasarela, sin transacción abierta.
    try:
        respuesta = pasarela.reembolsar(referencia_pago, valor, referencia_interna=referencia_interna)
    except Exception as error:  # regla 12: pudo haber devuelto el dinero
        logger.critical(
            "CONCILIAR: la pasarela no respondió al reembolso %s (%s); quedó PENDIENTE",
            id_reembolso, type(error).__name__,
        )
        return repo.obtener_reembolso(db, id_reembolso)

    # (c) Transacción corta para guardar el resultado.
    def aplicar() -> Reembolso:
        reembolso = repo.obtener_reembolso_para_actualizar(db, id_reembolso)
        if reembolso.estado != EstadoReembolso.PENDIENTE or reembolso.intentos != intento_esperado:
            logger.critical(
                "CONCILIAR: respuesta tardía para el reembolso %s intento %s (estado=%s, intento=%s)",
                id_reembolso, intento_esperado, reembolso.estado.value, reembolso.intentos,
            )
            return reembolso
        if respuesta.aprobada and respuesta.referencia:
            reembolso.marcar_procesado(respuesta.referencia)
        else:
            reembolso.marcar_fallido(respuesta.motivo_rechazo or "Rechazado por la pasarela")
        return reembolso

    return _guardar_resultado(db, aplicar, f"reembolso {id_reembolso}", respuesta)


# ------------------------------------------------------------ conciliación
def conciliar_pago(db: Session, pasarela: PasarelaPago, compras: ConsultaCompras, id_pago: int) -> Pago:
    """Solo ADMINISTRADOR. Resuelve un pago que quedó PENDIENTE preguntándole a
    la pasarela por su referencia interna (regla 12)."""
    pago = repo.obtener_pago(db, id_pago)
    if pago is None:
        raise NoEncontradoError(f"Pago {id_pago} no encontrado")
    _exigir_conciliable(pago.estado == EstadoPago.PENDIENTE, pago.fecha_hora)
    db.rollback()  # no se deja la transacción abierta mientras se consulta la pasarela
    respuesta = _consultar(pasarela, referencia_de_pago(id_pago))
    if respuesta is None:
        respuesta = RespuestaPasarela(aprobada=False, motivo_rechazo="La pasarela no recibió el cobro")
    resultado, compra_confirmada, ya_reembolsado, cobro_tardio, id_reembolso_pendiente = _aplicar_respuesta_de_cobro(
        db, compras, id_pago, respuesta
    )
    if cobro_tardio:
        devuelto = _devolver_cobro_tardio(
            db, pasarela, resultado, respuesta.referencia or "", id_reembolso=id_reembolso_pendiente
        )
        detalle_devolucion = (
            "Se devolvió el dinero completo" if devuelto else "La devolución quedó en proceso de verificación"
        )
        raise ReglaNegocioError(
            f"El cobro tardío llegó cuando el pago ya había sido conciliado como rechazado. {detalle_devolucion}"
        )
    if resultado.esta_aprobado():
        if compra_confirmada:
            _avisar_compra_confirmada(db, compras, resultado)
        elif not ya_reembolsado:
            _devolver_pago_completo(db, pasarela, id_pago, id_reembolso=id_reembolso_pendiente)
            db.refresh(resultado)
    return resultado


def conciliar_reembolso(db: Session, pasarela: PasarelaPago, id_reembolso: int) -> Reembolso:
    """Solo ADMINISTRADOR. Igual que ``conciliar_pago``, para un reembolso PENDIENTE."""
    reembolso = repo.obtener_reembolso(db, id_reembolso)
    if reembolso is None:
        raise NoEncontradoError(f"Reembolso {id_reembolso} no encontrado")
    _exigir_conciliable(reembolso.estado == EstadoReembolso.PENDIENTE, reembolso.fecha_solicitud)
    referencia = referencia_de_reembolso(reembolso)
    intento_esperado = reembolso.intentos
    db.rollback()
    respuesta = _consultar(pasarela, referencia)
    if respuesta is None:
        # Nunca le llegó: se marca FALLIDO (no descuenta saldo) y se puede reintentar.
        respuesta = RespuestaPasarela(aprobada=False, motivo_rechazo="La pasarela no recibió el reembolso")

    def aplicar() -> Reembolso:
        actual = repo.obtener_reembolso_para_actualizar(db, id_reembolso)
        if actual.estado == EstadoReembolso.PENDIENTE and actual.intentos == intento_esperado:
            if respuesta.aprobada and respuesta.referencia:
                actual.marcar_procesado(respuesta.referencia)
            else:
                actual.marcar_fallido(respuesta.motivo_rechazo or "Rechazado por la pasarela")
        return actual

    return _guardar_resultado(db, aplicar, f"reembolso {id_reembolso}", respuesta)


def _exigir_conciliable(esta_pendiente: bool, desde) -> None:
    if not esta_pendiente:
        raise ReglaNegocioError("Solo se concilia una operación PENDIENTE")
    if a_utc(desde) + ESPERA_ANTES_DE_CONCILIAR > ahora_utc():
        raise ReglaNegocioError("La operación puede seguir en curso. Espera 5 minutos antes de conciliarla")


def _consultar(pasarela: PasarelaPago, referencia: str) -> RespuestaPasarela | None:
    try:
        return pasarela.consultar_transaccion(referencia)
    except Exception as error:
        raise ServicioNoDisponibleError("La pasarela no responde. Intenta conciliar más tarde") from error
