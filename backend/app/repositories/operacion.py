"""Acceso a datos del dominio Operación.

El repositorio SOLO habla con la base de datos (consultas). No decide reglas de
negocio: eso lo hace ``services/operacion.py``.
"""

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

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
from app.repositories.comun import guardar  # noqa: F401 - la usan los servicios



# ---------------------------------------------------------------------- Ciudad
def obtener_ciudad(db: Session, id_ciudad: int) -> Ciudad | None:
    return db.get(Ciudad, id_ciudad)


def buscar_ciudad(db: Session, nombre: str, departamento: str) -> Ciudad | None:
    """Igual sin importar mayúsculas (ni tildes en SQLite). Se compara con ``lower``
    (no ILIKE): así un "%" o "_" en el nombre no funciona como comodín."""
    consulta = select(Ciudad).where(
        func.lower(Ciudad.nombre) == func.lower(nombre),
        func.lower(Ciudad.departamento) == func.lower(departamento),
    )
    return db.scalars(consulta).first()


def listar_ciudades(db: Session) -> list[Ciudad]:
    return list(db.scalars(select(Ciudad).order_by(Ciudad.nombre)))


# ------------------------------------------------------------------------ Ruta
def obtener_ruta(db: Session, id_ruta: int) -> Ruta | None:
    return db.get(Ruta, id_ruta)


def _bloquear(db: Session, modelo, condicion, lectura: bool = False):
    """``SELECT ... FOR UPDATE OF <tabla>`` (``FOR SHARE`` si ``lectura``).

    ``of=modelo``: las relaciones ``lazy="joined"`` usan LEFT JOIN y
    PostgreSQL no deja bloquear el lado opcional de un LEFT JOIN. SQLite
    ignora el bloqueo (las pruebas allí corren de a una petición).
    """
    consulta = (
        select(modelo)
        .where(condicion)
        .with_for_update(of=modelo, read=lectura)
        .execution_options(populate_existing=True)
    )
    return db.scalars(consulta).unique().first()


def obtener_ruta_para_actualizar(db: Session, id_ruta: int) -> Ruta | None:
    return _bloquear(db, Ruta, Ruta.id_ruta == id_ruta)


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


def obtener_bus_para_actualizar(db: Session, id_bus: int) -> Bus | None:
    return _bloquear(db, Bus, Bus.id_bus == id_bus)


def buscar_bus_por_placa_o_numero(db: Session, placa: str, numero_interno: str) -> Bus | None:
    consulta = select(Bus).where((Bus.placa == placa) | (Bus.numero_interno == numero_interno))
    return db.scalars(consulta).first()


def listar_buses(db: Session) -> list[Bus]:
    return list(db.scalars(select(Bus).order_by(Bus.id_bus)))


# ------------------------------------------------------------------- Conductor
def obtener_conductor(db: Session, id_conductor: int) -> Conductor | None:
    return db.get(Conductor, id_conductor)


def obtener_conductor_para_actualizar(db: Session, id_conductor: int) -> Conductor | None:
    return _bloquear(db, Conductor, Conductor.id_conductor == id_conductor)


def buscar_conductor_por_documento_o_licencia(
    db: Session,
    documento: str | None,
    licencia: str | None,
    excluir_id: int | None = None,
) -> Conductor | None:
    condiciones = []
    if documento is not None:
        condiciones.append(Conductor.numero_documento == documento)
    if licencia is not None:
        condiciones.append(Conductor.numero_licencia == licencia)
    if not condiciones:
        return None
    filtro = condiciones[0] if len(condiciones) == 1 else (condiciones[0] | condiciones[1])
    consulta = select(Conductor).where(filtro)
    if excluir_id is not None:
        consulta = consulta.where(Conductor.id_conductor != excluir_id)
    return db.scalars(consulta).first()


def listar_conductores(db: Session) -> list[Conductor]:
    return list(db.scalars(select(Conductor).order_by(Conductor.apellidos, Conductor.nombres)))


# ----------------------------------------------------------------------- Viaje
def obtener_viaje(db: Session, id_viaje: int) -> Viaje | None:
    consulta = select(Viaje).options(selectinload(Viaje.bus)).where(Viaje.id_viaje == id_viaje)
    return db.scalars(consulta).first()


def obtener_viaje_para_actualizar(db: Session, id_viaje: int) -> Viaje | None:
    """Bloqueo exclusivo: lo usan asignar bus/conductor, iniciar, finalizar y cancelar."""
    return _bloquear(db, Viaje, Viaje.id_viaje == id_viaje)


def obtener_viaje_para_vender(db: Session, id_viaje: int) -> Viaje | None:
    """Bloqueo COMPARTIDO (``FOR SHARE``): varias reservas del mismo viaje
    pasan a la vez, pero esperan si el administrador está cancelando el viaje
    o cambiando el bus (y al revés)."""
    return _bloquear(db, Viaje, Viaje.id_viaje == id_viaje, lectura=True)


def conductor_en_viajes_pendientes_hasta(db: Session, id_conductor: int) -> list[Viaje]:
    """Viajes PROGRAMADOS o EN_CURSO del conductor (para revisar su licencia)."""
    consulta = select(Viaje).where(
        Viaje.id_conductor == id_conductor, Viaje.estado.in_(ESTADOS_QUE_OCUPAN)
    )
    return list(db.scalars(consulta).unique())


def listar_viajes(
    db: Session, estado: EstadoViaje | None, id_ruta: int | None, limite: int = 100, desde: int = 0
) -> list[Viaje]:
    consulta = (
        select(Viaje)
        .options(selectinload(Viaje.bus))
        .order_by(Viaje.fecha_hora_salida, Viaje.id_viaje)
        .limit(limite)
        .offset(desde)
    )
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
    limite: int = 50,
    offset: int = 0,
) -> list[Viaje]:
    """Viajes PROGRAMADOS, CON BUS, de una ruta activa que salen en [desde, hasta).

    Un viaje sin bus no tiene sillas: no se puede vender (ver
    ``services.operacion.viaje_se_puede_vender``), así que no se muestra.
    """
    consulta = (
        select(Viaje)
        .join(Viaje.ruta)
        .options(selectinload(Viaje.bus))
        .where(
            Ruta.activa.is_(True),
            Viaje.estado == EstadoViaje.PROGRAMADO,
            Viaje.id_bus.is_not(None),
            Viaje.fecha_hora_salida >= a_utc(desde),
        )
        .order_by(Viaje.fecha_hora_salida, Viaje.id_viaje)
        .limit(limite)
        .offset(offset)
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


def hay_viaje_en_curso(
    db: Session,
    *,
    id_bus: int | None = None,
    id_conductor: int | None = None,
    excluir_id_viaje: int | None = None,
) -> bool:
    """¿El bus o el conductor ya está en otro viaje EN_CURSO?"""
    consulta = select(Viaje.id_viaje).where(Viaje.estado == EstadoViaje.EN_CURSO)
    if id_bus is not None:
        consulta = consulta.where(Viaje.id_bus == id_bus)
    if id_conductor is not None:
        consulta = consulta.where(Viaje.id_conductor == id_conductor)
    if excluir_id_viaje is not None:
        consulta = consulta.where(Viaje.id_viaje != excluir_id_viaje)
    return db.scalars(consulta.limit(1)).first() is not None

