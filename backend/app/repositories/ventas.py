"""Acceso a datos del dominio Ventas.

Solo consultas y ``flush()``: el commit lo hace el servicio con ``confirmar(db)``.
"""

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.enums import EstadoCompra, EstadoTiquete, TipoDocumento
from app.models.ventas import Cancelacion, Compra, Pasajero, SillaViaje, Tiquete


def guardar(db: Session, entidad: object) -> None:
    db.add(entidad)
    db.flush()  # asigna el id sin cerrar la transacción


# ------------------------------------------------------------- SillaViaje
def listar_sillas_de_viaje(db: Session, id_viaje: int) -> list[SillaViaje]:
    consulta = select(SillaViaje).where(SillaViaje.id_viaje == id_viaje).order_by(SillaViaje.numero_silla)
    return list(db.scalars(consulta))


def bloquear_sillas(db: Session, id_viaje: int, ids_silla: Iterable[int]) -> list[SillaViaje]:
    """Lee las sillas con ``SELECT ... FOR UPDATE``, SIEMPRE en el mismo orden.

    En PostgreSQL otra compra que pida alguna de estas sillas espera a que esta
    transacción termine. El orden fijo (por id) evita que dos compras se
    bloqueen mutuamente (deadlock) al pedir las mismas sillas en otro orden.
    SQLite ignora FOR UPDATE; ahí protege la columna ``version``.
    """
    consulta = (
        select(SillaViaje)
        .where(SillaViaje.id_viaje == id_viaje, SillaViaje.id_silla.in_(list(ids_silla)))
        .order_by(SillaViaje.id_silla_viaje)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(consulta))


# ------------------------------------------------------------------ Compra
def obtener_compra(db: Session, id_compra: int) -> Compra | None:
    return db.get(Compra, id_compra)


def obtener_compra_para_actualizar(db: Session, id_compra: int) -> Compra | None:
    consulta = (
        select(Compra)
        .where(Compra.id_compra == id_compra)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return db.scalars(consulta).first()


def listar_compras_de_usuario(db: Session, id_usuario: int) -> list[Compra]:
    consulta = select(Compra).where(Compra.id_usuario == id_usuario).order_by(Compra.id_compra.desc())
    return list(db.scalars(consulta))


def listar_compras_pendientes_de_usuario(db: Session, id_usuario: int) -> list[Compra]:
    consulta = select(Compra).where(
        Compra.id_usuario == id_usuario, Compra.estado == EstadoCompra.PENDIENTE_PAGO
    )
    return list(db.scalars(consulta))


def listar_compras_pendientes_de_viaje(db: Session, id_viaje: int) -> list[Compra]:
    consulta = (
        select(Compra)
        .join(SillaViaje, SillaViaje.id_compra == Compra.id_compra)
        .where(SillaViaje.id_viaje == id_viaje, Compra.estado == EstadoCompra.PENDIENTE_PAGO)
        .distinct()
    )
    return list(db.scalars(consulta))


# ---------------------------------------------------------------- Tiquete
def obtener_tiquete(db: Session, id_tiquete: int) -> Tiquete | None:
    return db.get(Tiquete, id_tiquete)


def listar_tiquetes_vendidos_de_viaje(db: Session, id_viaje: int) -> list[Tiquete]:
    """Tiquetes ACTIVOS de compras PAGADAS del viaje (los que suben al bus)."""
    consulta = (
        select(Tiquete)
        .join(Tiquete.silla_viaje)
        .join(Tiquete.compra)
        .where(
            SillaViaje.id_viaje == id_viaje,
            Tiquete.estado == EstadoTiquete.ACTIVO,
            Compra.estado == EstadoCompra.PAGADA,
        )
        .order_by(SillaViaje.numero_silla)
    )
    return list(db.scalars(consulta))


def listar_tiquetes_activos_de_viaje(db: Session, id_viaje: int) -> list[Tiquete]:
    """Tiquetes ACTIVOS del viaje, pagados o todavía en reserva."""
    consulta = (
        select(Tiquete)
        .join(Tiquete.silla_viaje)
        .where(SillaViaje.id_viaje == id_viaje, Tiquete.estado == EstadoTiquete.ACTIVO)
    )
    return list(db.scalars(consulta))


def listar_cancelaciones_de_viaje(db: Session, id_viaje: int, ids: Iterable[int] | None = None) -> list[Cancelacion]:
    consulta = (
        select(Cancelacion)
        .join(Cancelacion.tiquete)
        .join(Tiquete.silla_viaje)
        .where(SillaViaje.id_viaje == id_viaje)
        .order_by(Cancelacion.id_cancelacion)
    )
    if ids is not None:
        consulta = consulta.where(Cancelacion.id_cancelacion.in_(list(ids)))
    return list(db.scalars(consulta))


# ---------------------------------------------------------------- Pasajero
def obtener_pasajero_por_documento(db: Session, tipo: TipoDocumento, numero: str) -> Pasajero | None:
    consulta = select(Pasajero).where(Pasajero.tipo_documento == tipo, Pasajero.numero_documento == numero)
    return db.scalars(consulta).first()


def pasajero_viajo_con_usuario(db: Session, id_pasajero: int, id_usuario: int) -> bool:
    """¿El pasajero aparece en alguna compra de este usuario? (para autocompletar)."""
    consulta = (
        select(Tiquete.id_tiquete)
        .join(Tiquete.compra)
        .where(Tiquete.id_pasajero == id_pasajero, Compra.id_usuario == id_usuario)
        .limit(1)
    )
    return db.scalars(consulta).first() is not None
