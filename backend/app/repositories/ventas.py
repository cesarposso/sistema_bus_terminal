"""Acceso a datos del dominio Ventas.

Solo consultas y ``flush()``: el commit lo hace el servicio con ``confirmar(db)``.

Orden de bloqueo (igual en todo el backend, así no hay deadlocks):
viaje -> compras (por id) -> sillas (por id).
"""

from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import delete, exists, func, or_, select, text
from sqlalchemy.orm import Session, selectinload

from app.enums import EstadoCompra, EstadoTiquete, TipoDocumento
from app.models.ventas import Cancelacion, Compra, Pasajero, SillaViaje, Tiquete
from app.repositories.comun import guardar  # noqa: F401 - la usan los servicios

# Clave del candado por usuario en PostgreSQL (pg_advisory_xact_lock(clave, id)).
_CANDADO_RESERVAS = 7301

# Al leer compras se traen de una vez sus tiquetes, sillas, pasajeros y
# cancelaciones (antes: una consulta por cada tiquete, el problema "N+1").
_COMPRA_COMPLETA = (
    selectinload(Compra.tiquetes).selectinload(Tiquete.silla_viaje),
    selectinload(Compra.tiquetes).selectinload(Tiquete.pasajero),
    selectinload(Compra.tiquetes).selectinload(Tiquete.cancelacion),
)


def bloquear_reservas_de_usuario(db: Session, id_usuario: int) -> None:
    """Candado por usuario hasta el fin de la transacción (solo PostgreSQL).

    Sin esto, 10 peticiones simultáneas del mismo cliente veían "0 compras sin
    pagar" a la vez y todas pasaban el límite. SQLite no lo necesita: escribe
    de a una transacción.
    """
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:clave, :id)"), {"clave": _CANDADO_RESERVAS, "id": id_usuario})


# ------------------------------------------------------------- SillaViaje
def listar_sillas_de_viaje(db: Session, id_viaje: int) -> list[SillaViaje]:
    consulta = select(SillaViaje).where(SillaViaje.id_viaje == id_viaje).order_by(SillaViaje.numero_silla)
    return list(db.scalars(consulta))


def bloquear_sillas(db: Session, id_viaje: int, ids_silla: Iterable[int]) -> list[SillaViaje]:
    """Lee las sillas con ``SELECT ... FOR UPDATE``, SIEMPRE en el mismo orden (por id).

    En PostgreSQL otra compra que pida alguna de estas sillas espera a que esta
    transacción termine. SQLite ignora FOR UPDATE; ahí protege la columna ``version``.
    """
    consulta = (
        select(SillaViaje)
        .where(SillaViaje.id_viaje == id_viaje, SillaViaje.id_silla.in_(list(ids_silla)))
        .order_by(SillaViaje.id_silla_viaje)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(consulta))


def quitar_sillas_sin_historia(db: Session, id_viaje: int) -> None:
    """Borra las sillas del viaje que nunca tuvieron tiquete (al cambiar de bus).

    Las que sí tuvieron (reservas vencidas) se quedan DISPONIBLES: los tiquetes
    cancelados las siguen apuntando, y el mapa solo muestra las del bus actual.
    """
    con_tiquete = exists().where(Tiquete.id_silla_viaje == SillaViaje.id_silla_viaje)
    db.execute(
        delete(SillaViaje)
        .where(SillaViaje.id_viaje == id_viaje, ~con_tiquete)
        .execution_options(synchronize_session=False)
    )


# ------------------------------------------------------------------ Compra
def obtener_compra(db: Session, id_compra: int) -> Compra | None:
    return db.get(Compra, id_compra, options=_COMPRA_COMPLETA)


def obtener_compra_para_actualizar(db: Session, id_compra: int) -> Compra | None:
    consulta = (
        select(Compra)
        .where(Compra.id_compra == id_compra)
        .with_for_update(of=Compra)
        .execution_options(populate_existing=True)
    )
    return db.scalars(consulta).first()


def bloquear_compra_sin_esperar(db: Session, id_compra: int) -> Compra | None:
    """``FOR UPDATE SKIP LOCKED``: para expirar al consultar. Si otra petición
    la tiene bloqueada (está pagando o reservando), se deja quieta."""
    consulta = (
        select(Compra)
        .where(Compra.id_compra == id_compra)
        .with_for_update(of=Compra, skip_locked=True)
        .execution_options(populate_existing=True)
    )
    return db.scalars(consulta).first()


def bloquear_compras(db: Session, ids_compra: Iterable[int]) -> list[Compra]:
    """Bloquea varias compras, siempre en orden de id."""
    ids = sorted(set(ids_compra))
    if not ids:
        return []
    consulta = (
        select(Compra)
        .where(Compra.id_compra.in_(ids))
        .order_by(Compra.id_compra)
        .options(selectinload(Compra.tiquetes).selectinload(Tiquete.silla_viaje))
        .with_for_update(of=Compra)
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(consulta))


def compras_que_retienen_sillas(db: Session, id_viaje: int, ids_silla: Iterable[int]) -> list[int]:
    """Ids de las compras PENDIENTES que tienen alguna de esas sillas.

    Se bloquean ANTES que las sillas: si la reserva de una de ellas venció, al
    expirarla se sueltan también sus otras sillas, y así nadie toma sillas en
    desorden.
    """
    consulta = (
        select(SillaViaje.id_compra)
        .join(Compra, Compra.id_compra == SillaViaje.id_compra)
        .where(
            SillaViaje.id_viaje == id_viaje,
            SillaViaje.id_silla.in_(list(ids_silla)),
            Compra.estado == EstadoCompra.PENDIENTE_PAGO,
        )
        .distinct()
    )
    return sorted(db.scalars(consulta))


def listar_compras_de_usuario(db: Session, id_usuario: int, limite: int = 50, desde: int = 0) -> list[Compra]:
    consulta = (
        select(Compra)
        .where(Compra.id_usuario == id_usuario)
        .order_by(Compra.id_compra.desc())
        .limit(limite)
        .offset(desde)
        .options(*_COMPRA_COMPLETA)
    )
    return list(db.scalars(consulta))


def listar_compras_pendientes_de_usuario(db: Session, id_usuario: int) -> list[Compra]:
    consulta = select(Compra).where(
        Compra.id_usuario == id_usuario, Compra.estado == EstadoCompra.PENDIENTE_PAGO
    )
    return list(db.scalars(consulta))


def bloquear_compras_pendientes_de_viaje(db: Session, id_viaje: int) -> list[Compra]:
    ids = db.scalars(
        select(SillaViaje.id_compra)
        .join(Compra, Compra.id_compra == SillaViaje.id_compra)
        .where(SillaViaje.id_viaje == id_viaje, Compra.estado == EstadoCompra.PENDIENTE_PAGO)
        .distinct()
    )
    # Se vuelve a filtrar por estado: mientras se esperaba el bloqueo, alguna
    # pudo pagarse o vencer.
    return [c for c in bloquear_compras(db, list(ids)) if c.esta_pendiente()]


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
        .options(selectinload(Tiquete.pasajero), selectinload(Tiquete.silla_viaje), selectinload(Tiquete.compra))
    )
    return list(db.scalars(consulta))


def listar_tiquetes_activos_de_viaje(db: Session, id_viaje: int) -> list[Tiquete]:
    """Tiquetes ACTIVOS del viaje, pagados o todavía en reserva."""
    consulta = (
        select(Tiquete)
        .join(Tiquete.silla_viaje)
        .where(SillaViaje.id_viaje == id_viaje, Tiquete.estado == EstadoTiquete.ACTIVO)
        .options(selectinload(Tiquete.compra))
    )
    return list(db.scalars(consulta))


def listar_cancelaciones_de_viaje(db: Session, id_viaje: int) -> list[Cancelacion]:
    consulta = (
        select(Cancelacion)
        .join(Cancelacion.tiquete)
        .join(Tiquete.silla_viaje)
        .where(SillaViaje.id_viaje == id_viaje)
        .order_by(Cancelacion.id_cancelacion)
        .options(selectinload(Cancelacion.tiquete).selectinload(Tiquete.compra))
    )
    return list(db.scalars(consulta))


def obtener_cancelacion(db: Session, id_cancelacion: int) -> Cancelacion | None:
    return db.get(Cancelacion, id_cancelacion)


# ---------------------------------------------------------------- Pasajero
def obtener_pasajero(db: Session, id_usuario: int, tipo: TipoDocumento, numero: str) -> Pasajero | None:
    """Pasajero de la libreta de ESE comprador (nunca de otro)."""
    consulta = select(Pasajero).where(
        Pasajero.id_usuario == id_usuario,
        Pasajero.tipo_documento == tipo,
        Pasajero.numero_documento == numero,
    )
    return db.scalars(consulta).first()


def obtener_pasajero_para_actualizar(
    db: Session, id_usuario: int, tipo: TipoDocumento, numero: str
) -> Pasajero | None:
    consulta = (
        select(Pasajero)
        .where(
            Pasajero.id_usuario == id_usuario,
            Pasajero.tipo_documento == tipo,
            Pasajero.numero_documento == numero,
        )
        .with_for_update()
    )
    return db.scalars(consulta).first()


def obtener_id_viaje_de_compra(db: Session, id_compra: int) -> int | None:
    consulta = (
        select(SillaViaje.id_viaje)
        .join(Tiquete, Tiquete.id_silla_viaje == SillaViaje.id_silla_viaje)
        .where(Tiquete.id_compra == id_compra)
        .limit(1)
    )
    return db.scalar(consulta)


def usuario_tiene_compra_en_viaje(db: Session, id_usuario: int, id_viaje: int) -> bool:
    consulta = (
        select(Compra.id_compra)
        .join(Tiquete, Tiquete.id_compra == Compra.id_compra)
        .join(SillaViaje, SillaViaje.id_silla_viaje == Tiquete.id_silla_viaje)
        .where(Compra.id_usuario == id_usuario, SillaViaje.id_viaje == id_viaje)
        .limit(1)
    )
    return db.scalar(consulta) is not None


def pasajero_tiene_tiquetes_pagados(db: Session, id_pasajero: int) -> bool:
    consulta = (
        select(func.count(Tiquete.id_tiquete))
        .join(Tiquete.compra)
        .where(Tiquete.id_pasajero == id_pasajero, Compra.estado == EstadoCompra.PAGADA)
    )
    return db.scalar(consulta) > 0


def ids_compras_pendientes_de_pasajero(db: Session, id_pasajero: int) -> list[int]:
    consulta = (
        select(Tiquete.id_compra)
        .join(Tiquete.compra)
        .where(Tiquete.id_pasajero == id_pasajero, Compra.estado == EstadoCompra.PENDIENTE_PAGO)
        .distinct()
    )
    return list(db.scalars(consulta))


def ids_compras_pendientes_vencidas_de_viajes(
    db: Session, ids_viaje: list[int], limite_expiracion: datetime
) -> list[int]:
    """Ids de compras PENDIENTE_PAGO cuya ventana de reserva + margen ya venció."""
    if not ids_viaje:
        return []
    consulta = (
        select(Compra.id_compra)
        .join(Tiquete, Tiquete.id_compra == Compra.id_compra)
        .join(SillaViaje, SillaViaje.id_silla_viaje == Tiquete.id_silla_viaje)
        .where(
            SillaViaje.id_viaje.in_(ids_viaje),
            Tiquete.estado == EstadoTiquete.ACTIVO,
            Compra.estado == EstadoCompra.PENDIENTE_PAGO,
            Compra.fecha_hora_expiracion <= limite_expiracion,
        )
        .distinct()
    )
    return list(db.scalars(consulta))


def contar_ocupadas_por_viaje(
    db: Session, ids_viaje: list[int], limite_expiracion: datetime, compras_con_pago: set[int]
) -> dict[int, int]:
    """Cuenta en una sola consulta los tiquetes ACTIVOS que ocupan silla en cada viaje."""
    if not ids_viaje:
        return {}
    reserva_no_vencida = Compra.fecha_hora_expiracion > limite_expiracion
    if compras_con_pago:
        reserva_vigente = or_(reserva_no_vencida, Compra.id_compra.in_(compras_con_pago))
    else:
        reserva_vigente = reserva_no_vencida
    consulta = (
        select(SillaViaje.id_viaje, func.count(Tiquete.id_tiquete))
        .join(Tiquete, Tiquete.id_silla_viaje == SillaViaje.id_silla_viaje)
        .join(Compra, Compra.id_compra == Tiquete.id_compra)
        .where(
            SillaViaje.id_viaje.in_(ids_viaje),
            Tiquete.estado == EstadoTiquete.ACTIVO,
            or_(
                Compra.estado == EstadoCompra.PAGADA,
                (Compra.estado == EstadoCompra.PENDIENTE_PAGO) & reserva_vigente,
            ),
        )
        .group_by(SillaViaje.id_viaje)
    )
    return {id_viaje: int(total) for id_viaje, total in db.execute(consulta)}
