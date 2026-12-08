"""Adaptadores de Ventas para los puertos de Pagos y Operación.

Pagos y Operación NO importan Ventas (evita ciclos). Cada uno define lo que
necesita (``pagos.ConsultaCompras`` y ``operacion.VentasDeViaje``) y aquí
Ventas lo implementa. ``main.py`` los conecta vía ``app.dependency_overrides``.
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.exceptions import ReglaNegocioError
from app.core.tiempo import a_utc, ahora_utc
from app.enums import EstadoCompra
from app.externos.notificaciones import ServicioNotificaciones, get_notificaciones
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.models.ventas import Compra
from app.repositories import ventas as repo
from app.services import identidad as servicio_identidad
from app.services import operacion as servicio_operacion
from app.services import pagos as servicio_pagos
from app.services import ventas as servicio
from app.services.pagos import CompraPorPagar

logger = logging.getLogger(__name__)


# ====================================================== puerto para Pagos
class ComprasDeVentas:
    """Implementa ``services.pagos.ConsultaCompras``."""

    def __init__(self, notificaciones: Callable[[], ServicioNotificaciones] = get_notificaciones) -> None:
        self._notificaciones = notificaciones

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None:
        """La compra queda BLOQUEADA hasta que Pagos guarde el pago PENDIENTE:
        mientras tanto nadie le quita pasajeros ni la expira."""
        id_viaje = repo.obtener_id_viaje_de_compra(db, id_compra)
        if id_viaje is not None:
            servicio_operacion.bloquear_viaje_compartido(db, id_viaje)
        compra = repo.obtener_compra_para_actualizar(db, id_compra)
        if compra is None:
            return None
        ahora = ahora_utc()
        return CompraPorPagar(
            id_compra=compra.id_compra,
            id_usuario=compra.id_usuario,
            total=compra.calcular_total(),
            # Además de estar pendiente y a tiempo, el viaje tiene que seguir a
            # la venta: no se cobra un viaje que ya salió o se canceló.
            pendiente_de_pago=compra.puede_pagarse(ahora) and servicio.viaje_de_compra_a_la_venta(db, compra, ahora),
        )

    def confirmar_compra(self, db: Session, id_compra: int, valor_pagado: Decimal) -> bool:
        """RF-20/RF-21. Corre DENTRO de la transacción en la que Pagos guarda el
        pago APROBADO: o quedan las dos cosas o ninguna.

        Si la compra ya no se puede confirmar, se CIERRA aquí mismo (CANCELADA,
        sillas libres) y se devuelve False: Pagos devuelve el dinero completo y
        le responde 409 al cliente. Así nunca queda "pago aprobado sin tiquetes".
        """
        id_viaje = repo.obtener_id_viaje_de_compra(db, id_compra)
        if id_viaje is not None:
            servicio_operacion.bloquear_viaje_compartido(db, id_viaje)
        compra = repo.obtener_compra_para_actualizar(db, id_compra)
        if compra is None:
            return False
        motivo = self._motivo_para_no_confirmar(db, compra, Decimal(valor_pagado))
        if motivo is None:
            try:
                compra.confirmar(ahora_utc())
                return True
            except ReglaNegocioError as error:
                motivo = str(error)
        logger.warning("La compra %s no se confirmó tras el pago (%s): se cierra y se devuelve el dinero", id_compra, motivo)
        compra.cancelar_sin_confirmar()
        return False

    @staticmethod
    def _motivo_para_no_confirmar(db: Session, compra, valor_pagado: Decimal) -> str | None:
        if not compra.esta_pendiente():
            return f"la compra está {compra.estado.value}"
        if not compra.tiquetes_activos:
            return "la compra no tiene tiquetes"
        if compra.calcular_total() != valor_pagado:
            return "el total cambió después de empezar el cobro"
        if any(t.silla_viaje.compra is not compra for t in compra.tiquetes_activos):
            return "alguna silla ya no es de esta compra"
        if not servicio.viaje_de_compra_a_la_venta(db, compra, ahora_utc()):
            return "el viaje ya no está a la venta"
        return None

    def despues_de_confirmar(self, db: Session, id_compra: int) -> None:
        """RF-22: correo con los tiquetes. Si falla, la compra sigue PAGADA."""
        try:
            compra = repo.obtener_compra(db, id_compra)
            if compra is None or compra.estado != EstadoCompra.PAGADA:
                return
            contacto = servicio_identidad.obtener_contacto(db, compra.id_usuario)
            if contacto:
                correo, nombre = contacto
                codigos = [t.codigo for t in compra.tiquetes_activos]
                ruta, fecha_salida, placa_bus = _resumen_viaje_correo(db, compra.id_viaje)
                total = _formatear_cop(compra.calcular_total())
                self._notificaciones().enviar_tiquetes(
                    correo,
                    compra.id_compra,
                    codigos,
                    nombre=nombre,
                    ruta=ruta,
                    fecha_salida=fecha_salida,
                    placa_bus=placa_bus,
                    total=total,
                )
        except Exception:
            logger.exception("No se pudo enviar el correo de la compra %s (la compra sigue PAGADA)", id_compra)


# =================================================== puerto para Operación
@dataclass(frozen=True)
class _CanceladoDelViaje:
    id_usuario: int
    id_compra: int
    id_cancelacion: int
    valor: Decimal
    codigo: str
    por_la_empresa: bool


class TiquetesDeViaje:
    """Implementa ``services.operacion.VentasDeViaje``. Salvo
    ``despues_de_cancelar_viaje``, todo corre en la transacción de Operación,
    que ya tiene el viaje bloqueado."""

    def __init__(
        self,
        pasarela: Callable[[], PasarelaPago] = get_pasarela,
        notificaciones: Callable[[], ServicioNotificaciones] = get_notificaciones,
    ) -> None:
        self._pasarela = pasarela
        self._notificaciones = notificaciones

    def hay_sillas_vendidas(self, db: Session, id_viaje: int) -> bool:
        """Vendidas, con una reserva vigente o con un pago en curso."""
        ahora = ahora_utc()
        tiquetes = repo.listar_tiquetes_activos_de_viaje(db, id_viaje)
        con_pago = servicio_pagos.compras_con_pago_activo(db, list({t.id_compra for t in tiquetes}))
        return any(
            t.compra.estado == EstadoCompra.PAGADA
            or not t.compra.se_puede_expirar(ahora)
            or t.id_compra in con_pago
            for t in tiquetes
        )

    def al_cambiar_bus(self, db: Session, id_viaje: int) -> None:
        """Las compras vencidas se cierran y se borran las sillas del bus anterior
        que nunca tuvieron tiquete (antes quedaban huérfanas)."""
        compras = repo.bloquear_compras_pendientes_de_viaje(db, id_viaje)
        servicio.expirar_vencidas(db, compras, ahora_utc())
        repo.quitar_sillas_sin_historia(db, id_viaje)

    def al_iniciar_viaje(self, db: Session, id_viaje: int) -> None:
        """El bus salió: vencen todas las compras sin pago. Las que tienen un
        cobro en la pasarela se quedan; si después se aprueba, la compra ya no
        se confirma y Pagos devuelve el dinero."""
        compras = repo.bloquear_compras_pendientes_de_viaje(db, id_viaje)
        servicio.expirar_vencidas(db, compras, ahora_utc(), sin_esperar_plazo=True)

    def cancelar_tiquetes_del_viaje(self, db: Session, id_viaje: int) -> None:
        """RN-06, parte 1: dentro de la transacción de Operación, sin commit.

        Las compras sin pagar quedan CANCELADAS (también las que tienen un
        cobro en curso: si se aprueba después, Pagos lo devuelve completo).
        """
        ahora = ahora_utc()
        horas = servicio_operacion.obtener_info_viaje(db, id_viaje).horas_para_salida(ahora)
        for compra in repo.bloquear_compras_pendientes_de_viaje(db, id_viaje):
            compra.cancelar_por_viaje()
        vendidos = repo.listar_tiquetes_vendidos_de_viaje(db, id_viaje)
        if vendidos:
            repo.bloquear_compras(db, {t.id_compra for t in vendidos})
            for tiquete in repo.listar_tiquetes_vendidos_de_viaje(db, id_viaje):
                db.add(tiquete.cancelar_por_viaje(horas, ahora))
        db.flush()

    def usuario_tiene_compra_en_viaje(self, db: Session, id_usuario: int, id_viaje: int) -> bool:
        return repo.usuario_tiene_compra_en_viaje(db, id_usuario, id_viaje)

    def ocupadas_por_viaje(self, db: Session, ids_viaje: list[int]) -> dict[int, int]:
        """Solo lectura con GROUP BY: sillas ocupadas por viaje (sin commit en GET)."""
        if not ids_viaje:
            return {}
        limite_expiracion = a_utc(ahora_utc() - Compra.MARGEN_PAGO)
        vencidas = repo.ids_compras_pendientes_vencidas_de_viajes(db, ids_viaje, limite_expiracion)
        con_pago = servicio_pagos.compras_con_pago_activo(db, vencidas) if vencidas else set()
        return repo.contar_ocupadas_por_viaje(db, ids_viaje, limite_expiracion, con_pago)

    def despues_de_cancelar_viaje(self, db: Session, id_viaje: int) -> None:
        """RN-06, parte 2 (ya confirmado, en segundo plano): reembolsos del 100 % y correos."""
        cancelados = [
            _CanceladoDelViaje(
                id_usuario=c.tiquete.compra.id_usuario,
                id_compra=c.tiquete.id_compra,
                id_cancelacion=c.id_cancelacion,
                valor=Decimal(c.valor_reembolso),
                codigo=c.tiquete.codigo,
                # Un cliente cancela con máximo 90 %: el 100 % solo lo pone la empresa.
                por_la_empresa=c.porcentaje_reembolso == Decimal("100"),
            )
            for c in repo.listar_cancelaciones_de_viaje(db, id_viaje)
        ]
        con_reembolso = servicio_pagos.estados_de_reembolso(db, [c.id_cancelacion for c in cancelados])
        sin_reembolso = [c for c in cancelados if c.valor > 0 and c.id_cancelacion not in con_reembolso]
        if sin_reembolso:
            try:
                pasarela = self._pasarela()
            except Exception:
                logger.critical(
                    "CONCILIAR: viaje %s cancelado; no hay pasarela para reembolsar las cancelaciones %s",
                    id_viaje, [c.id_cancelacion for c in sin_reembolso],
                )
            else:
                for c in sin_reembolso:
                    servicio.pedir_reembolso(db, pasarela, c.id_compra, c.id_cancelacion, c.valor)
        self._avisar_compradores(db, id_viaje, [c for c in cancelados if c.por_la_empresa])

    def _avisar_compradores(self, db: Session, id_viaje: int, cancelados: list[_CanceladoDelViaje]) -> None:
        por_usuario: dict[int, list[str]] = {}
        for c in cancelados:
            por_usuario.setdefault(c.id_usuario, []).append(c.codigo)
        ruta, fecha_salida, _ = _resumen_viaje_correo(db, id_viaje)
        for id_usuario, codigos in por_usuario.items():
            try:
                contacto = servicio_identidad.obtener_contacto(db, id_usuario)
                if contacto:
                    correo, nombre = contacto
                    self._notificaciones().enviar_cancelacion_viaje(
                        correo,
                        id_viaje,
                        codigos,
                        nombre=nombre,
                        ruta=ruta,
                        fecha_salida=fecha_salida,
                    )
            except Exception:
                logger.exception("No se pudo avisar al usuario %s de la cancelación del viaje %s", id_usuario, id_viaje)


def _resumen_viaje_correo(db: Session, id_viaje: int | None) -> tuple[str | None, str | None, str | None]:
    if id_viaje is None:
        return None, None, None
    try:
        viaje = servicio_operacion.obtener_viaje(db, id_viaje)
    except Exception:
        return None, None, None
    ruta = f"{viaje.origen} -> {viaje.destino}"
    fecha_col = a_utc(viaje.fecha_hora_salida).astimezone(servicio_operacion.ZONA_COLOMBIA)
    return ruta, fecha_col.strftime("%d/%m/%Y %I:%M %p"), viaje.placa_bus


def _formatear_cop(valor: Decimal) -> str:
    entero = int(valor.quantize(Decimal("1")))
    return f"${entero:,} COP".replace(",", ".")
