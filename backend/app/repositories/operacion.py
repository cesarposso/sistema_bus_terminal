"""Acceso a datos del dominio Operación.

El repositorio SOLO habla con la base de datos (consultas). No decide reglas de
negocio: eso lo hace ``services/operacion.py``.
"""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.enums import EstadoViaje
from app.models.operacion import (
    ESTADOS_QUE_OCUPAN,
    Bus,
    Ciudad,
    Conductor,
    Ruta,
    Viaje,
)
from app.core.tiempo import a_utc


def guardar(db: Session, entidad: object) -> None:
    db.add(entidad)
    db.flush()  # asigna el id sin cerrar la transacción


# ---------------------------------------------------------------------- Ciudad
def obtener_ciudad(db: Session, id_ciudad: int) -> Ciudad | None:
    return db.get(Ciudad, id_ciudad)


def buscar_ciudad(db: Session, nombre: str, departamento: str) -> Ciudad | None:
    consulta = select(Ciudad).where(Ciudad.nombre.ilike(nombre), Ciudad.departamento.ilike(departamento))
    return db.scalars(consulta).first()


def listar_ciudades(db: Session) -> list[Ciudad]:
    return list(db.scalars(select(Ciudad).order_by(Ciudad.nombre)))


# ------------------------------------------------------------------------ Ruta
def obtener_ruta(db: Session, id_ruta: int) -> Ruta | None:
    return db.get(Ruta, id_ruta)


def buscar_ruta(db: Session, id_origen: int, id_destino: int) -> Ruta | None:
    consulta = select(Ruta).where(Ruta.id_ciudad_origen == id_origen, Ruta.id_ciudad_destino == id_destino)
    return db.scalars(consulta).first()


def listar_rutas(db: Session, solo_activas: bool) -> list[Ruta]:
    consulta = select(Ruta).order_by(Ruta.id_ruta)
    if solo_activas:
        consulta = consulta.where(Ruta.activa.is_(True))
    return list(db.scalars(consulta))


# ------------------------------------------------------------------------- Bus
def obtener_bus(db: Session, id_bus: int) -> Bus | None:
    return db.get(Bus, id_bus)


def buscar_bus_por_placa_o_numero(db: Session, placa: str, numero_interno: str) -> Bus | None:
    consulta = select(Bus).where((Bus.placa == placa) | (Bus.numero_interno == numero_interno))
    return db.scalars(consulta).first()


def listar_buses(db: Session) -> list[Bus]:
    return list(db.scalars(select(Bus).order_by(Bus.id_bus)))


# ------------------------------------------------------------------- Conductor
def obtener_conductor(db: Session, id_conductor: int) -> Conductor | None:
    return db.get(Conductor, id_conductor)


def buscar_conductor_por_documento_o_licencia(db: Session, documento: str, licencia: str) -> Conductor | None:
    consulta = select(Conductor).where(
        (Conductor.numero_documento == documento) | (Conductor.numero_licencia == licencia)
    )
    return db.scalars(consulta).first()


def listar_conductores(db: Session) -> list[Conductor]:
    return list(db.scalars(select(Conductor).order_by(Conductor.apellidos, Conductor.nombres)))


# ----------------------------------------------------------------------- Viaje
def obtener_viaje(db: Session, id_viaje: int) -> Viaje | None:
    return db.get(Viaje, id_viaje)


def listar_viajes(db: Session, estado: EstadoViaje | None, id_ruta: int | None) -> list[Viaje]:
    consulta = select(Viaje).order_by(Viaje.fecha_hora_salida)
    if estado is not None:
        consulta = consulta.where(Viaje.estado == estado)
    if id_ruta is not None:
        consulta = consulta.where(Viaje.id_ruta == id_ruta)
    return list(db.scalars(consulta))


def buscar_viajes(
    db: Session,
    id_origen: int | None,
    id_destino: int | None,
    desde: datetime,
    hasta: datetime | None,
) -> list[Viaje]:
    """Viajes PROGRAMADOS, CON BUS, de una ruta activa que salen en [desde, hasta).

    Un viaje sin bus no tiene sillas: no se puede vender (ver
    ``services.operacion.viaje_se_puede_vender``), así que no se muestra.
    """
    consulta = (
        select(Viaje)
        .join(Viaje.ruta)
        .where(
            Ruta.activa.is_(True),
            Viaje.estado == EstadoViaje.PROGRAMADO,
            Viaje.id_bus.is_not(None),
            Viaje.fecha_hora_salida >= a_utc(desde),
        )
        .order_by(Viaje.fecha_hora_salida)
    )
    if id_origen is not None:
        consulta = consulta.where(Ruta.id_ciudad_origen == id_origen)
    if id_destino is not None:
        consulta = consulta.where(Ruta.id_ciudad_destino == id_destino)
    if hasta is not None:
        consulta = consulta.where(Viaje.fecha_hora_salida < a_utc(hasta))
    return list(db.scalars(consulta))


def viajes_que_se_cruzan(
    db: Session,
    inicio: datetime,
    fin: datetime,
    *,
    id_bus: int | None = None,
    id_conductor: int | None = None,
    excluir_id_viaje: int | None = None,
) -> list[Viaje]:
    """Viajes activos del bus o del conductor que se solapan con [inicio, fin).

    Dos intervalos se cruzan cuando uno empieza antes de que el otro termine
    y viceversa: salida_otro < fin  Y  inicio < llegada_otro.
    """
    consulta = select(Viaje).where(
        Viaje.estado.in_(ESTADOS_QUE_OCUPAN),
        Viaje.fecha_hora_salida < a_utc(fin),
        Viaje.fecha_hora_llegada_estimada > a_utc(inicio),
    )
    if id_bus is not None:
        consulta = consulta.where(Viaje.id_bus == id_bus)
    if id_conductor is not None:
        consulta = consulta.where(Viaje.id_conductor == id_conductor)
    if excluir_id_viaje is not None:
        consulta = consulta.where(Viaje.id_viaje != excluir_id_viaje)
    return list(db.scalars(consulta))


def hay_viajes_pendientes(
    db: Session,
    *,
    id_ruta: int | None = None,
    id_bus: int | None = None,
    id_conductor: int | None = None,
) -> bool:
    """¿Hay viajes PROGRAMADOS o EN_CURSO de esa ruta, bus o conductor?"""
    consulta = select(Viaje.id_viaje).where(Viaje.estado.in_(ESTADOS_QUE_OCUPAN))
    if id_ruta is not None:
        consulta = consulta.where(Viaje.id_ruta == id_ruta)
    if id_bus is not None:
        consulta = consulta.where(Viaje.id_bus == id_bus)
    if id_conductor is not None:
        consulta = consulta.where(Viaje.id_conductor == id_conductor)
    return db.scalars(consulta.limit(1)).first() is not None

