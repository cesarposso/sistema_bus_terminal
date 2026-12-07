"""Endpoints del dominio Operación. Prefijo final: /api/v1/operacion

El router solo "traduce" HTTP <-> servicio: recibe el JSON ya validado por el
schema y llama al servicio. Los errores de dominio (404, 409...) los convierte
en HTTP el manejador único de ``main.py`` (ver ``app/core/exceptions.py``).
"""

import logging
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import UsuarioAutenticado, es_admin, requiere_admin, usuario_opcional
from app.core.exceptions import NoEncontradoError, PermisoDenegadoError
from app.enums import EstadoViaje
from app.schemas.operacion import (
    AsignarBus,
    AsignarConductor,
    BusCrear,
    BusRespuesta,
    CambiarEstadoBus,
    CambiarEstadoConductor,
    CiudadCrear,
    CiudadRespuesta,
    ConductorActualizar,
    ConductorCrear,
    ConductorRespuesta,
    RutaCrear,
    RutaModificar,
    RutaRespuesta,
    SillaRespuesta,
    ViajeCrear,
    ViajePublico,
    ViajeRespuesta,
)
from app.services import operacion as servicio
from app.services.operacion import VentasDeViaje, get_ventas_de_viaje

router = APIRouter(prefix="/operacion", tags=["operacion"])
logger = logging.getLogger(__name__)

# Endpoints de escritura y del panel interno: solo ADMINISTRADOR (token Bearer).
# Quedan públicos: consultar ciudades, rutas y buscar viajes con sus sillas.
SOLO_ADMIN = Depends(requiere_admin)


def _viaje_visible(
    db: Session,
    id_viaje: int,
    usuario: UsuarioAutenticado | None,
    ventas: VentasDeViaje | None = None,
):
    """Los viajes CANCELADOS, FINALIZADOS o de rutas inactivas solo los ve el
    administrador (o un comprador con compra en ese viaje)."""
    viaje = servicio.obtener_viaje(db, id_viaje, ventas)
    if not es_admin(usuario) and not servicio.viaje_visible_al_publico(viaje):
        es_comprador = (
            usuario is not None
            and ventas is not None
            and ventas.usuario_tiene_compra_en_viaje(db, usuario.id_usuario, id_viaje)
        )
        if not es_comprador:
            # 404 y no 403: al visitante no se le confirma que ese viaje existe.
            raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    return viaje


# ===================================================================== Ciudades
@router.post("/ciudades", response_model=CiudadRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def crear_ciudad(datos: CiudadCrear, db: Session = Depends(get_db)):
    return servicio.crear_ciudad(db, datos)


@router.get("/ciudades", response_model=list[CiudadRespuesta])
def listar_ciudades(db: Session = Depends(get_db)):
    return servicio.listar_ciudades(db)


# ======================================================================== Rutas
@router.post("/rutas", response_model=RutaRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def crear_ruta(datos: RutaCrear, db: Session = Depends(get_db)):
    return servicio.crear_ruta(db, datos)


@router.get("/rutas", response_model=list[RutaRespuesta])
def listar_rutas(
    incluir_inactivas: bool = Query(default=False, alias="incluirInactivas"),
    usuario: UsuarioAutenticado | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """Rutas activas. ``incluirInactivas=true`` solo para ADMINISTRADOR."""
    if incluir_inactivas and not es_admin(usuario):
        raise PermisoDenegadoError("Solo un administrador puede ver rutas inactivas")
    return servicio.listar_rutas(db, solo_activas=not incluir_inactivas)


@router.get("/rutas/{id_ruta}", response_model=RutaRespuesta)
def obtener_ruta(
    id_ruta: int,
    usuario: UsuarioAutenticado | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    ruta = servicio.obtener_ruta(db, id_ruta)
    if not ruta.activa and not es_admin(usuario):
        raise NoEncontradoError(f"Ruta {id_ruta} no encontrada")
    return ruta


@router.put("/rutas/{id_ruta}", response_model=RutaRespuesta, dependencies=[SOLO_ADMIN])
def modificar_ruta(id_ruta: int, datos: RutaModificar, db: Session = Depends(get_db)):
    return servicio.modificar_ruta(db, id_ruta, datos)


@router.post("/rutas/{id_ruta}/desactivar", response_model=RutaRespuesta, dependencies=[SOLO_ADMIN])
def desactivar_ruta(id_ruta: int, db: Session = Depends(get_db)):
    return servicio.desactivar_ruta(db, id_ruta)


@router.post("/rutas/{id_ruta}/activar", response_model=RutaRespuesta, dependencies=[SOLO_ADMIN])
def activar_ruta(id_ruta: int, db: Session = Depends(get_db)):
    return servicio.activar_ruta(db, id_ruta)


# ======================================================================= Buses
@router.post("/buses", response_model=BusRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def registrar_bus(datos: BusCrear, db: Session = Depends(get_db)):
    """Registra el bus y crea automáticamente sus sillas (1..capacidad)."""
    return servicio.registrar_bus(db, datos)


@router.get("/buses", response_model=list[BusRespuesta], dependencies=[SOLO_ADMIN])
def listar_buses(db: Session = Depends(get_db)):
    return servicio.listar_buses(db)


@router.get("/buses/{id_bus}", response_model=BusRespuesta, dependencies=[SOLO_ADMIN])
def obtener_bus(id_bus: int, db: Session = Depends(get_db)):
    return servicio.obtener_bus(db, id_bus)


@router.get("/buses/{id_bus}/sillas", response_model=list[SillaRespuesta], dependencies=[SOLO_ADMIN])
def listar_sillas_bus(id_bus: int, db: Session = Depends(get_db)):
    return servicio.obtener_bus(db, id_bus).sillas


@router.patch("/buses/{id_bus}/estado", response_model=BusRespuesta, dependencies=[SOLO_ADMIN])
def cambiar_estado_bus(id_bus: int, datos: CambiarEstadoBus, db: Session = Depends(get_db)):
    return servicio.cambiar_estado_bus(db, id_bus, datos.estado)


# ================================================================= Conductores
@router.post("/conductores", response_model=ConductorRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def registrar_conductor(datos: ConductorCrear, db: Session = Depends(get_db)):
    return servicio.registrar_conductor(db, datos)


@router.get("/conductores", response_model=list[ConductorRespuesta], dependencies=[SOLO_ADMIN])
def listar_conductores(db: Session = Depends(get_db)):
    return servicio.listar_conductores(db)


@router.get("/conductores/{id_conductor}", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def obtener_conductor(id_conductor: int, db: Session = Depends(get_db)):
    return servicio.obtener_conductor(db, id_conductor)


@router.patch("/conductores/{id_conductor}", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def actualizar_conductor(id_conductor: int, datos: ConductorActualizar, db: Session = Depends(get_db)):
    return servicio.actualizar_conductor(db, id_conductor, datos)


@router.patch("/conductores/{id_conductor}/estado", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def cambiar_estado_conductor(id_conductor: int, datos: CambiarEstadoConductor, db: Session = Depends(get_db)):
    return servicio.cambiar_estado_conductor(db, id_conductor, datos.estado)


# ======================================================================= Viajes
@router.post("/viajes", response_model=ViajeRespuesta, status_code=status.HTTP_201_CREATED)
def programar_viaje(
    datos: ViajeCrear,
    admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
):
    """Programa un viaje. Bus y conductor son opcionales aquí (se pueden asignar después).

    El administrador creador se toma del token, no del JSON.
    """
    return servicio.programar_viaje(db, datos, admin.id_usuario)


@router.get("/viajes", response_model=list[ViajeRespuesta], dependencies=[SOLO_ADMIN])
def listar_viajes(
    estado: EstadoViaje | None = None,
    id_ruta: int | None = Query(default=None, alias="idRuta", gt=0),
    limite: int = Query(100, ge=1, le=100),
    desde: int = Query(0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    """Listado para el panel del administrador (filtros opcionales, de a 100)."""
    return servicio.listar_viajes(db, estado, id_ruta, limite, desde, ventas)


# OJO: esta ruta va ANTES de /viajes/{id_viaje}; si no, FastAPI intentaría
# leer "buscar" como si fuera un id.
@router.get("/viajes/buscar", response_model=list[ViajePublico])
def buscar_viajes(
    id_origen: int | None = Query(default=None, alias="idOrigen", gt=0),
    id_destino: int | None = Query(default=None, alias="idDestino", gt=0),
    fecha: date | None = Query(
        default=None,
        description="Día del viaje en hora de Colombia, ej. 2026-12-01",
    ),
    limite: int = Query(50, ge=1, le=100),
    desde: int = Query(0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    """Búsqueda del cliente: viajes PROGRAMADOS con bus aún por salir (filtros opcionales)."""
    return servicio.buscar_viajes_disponibles(db, id_origen, id_destino, fecha, limite, desde, ventas)


@router.get("/viajes/{id_viaje}", response_model=ViajeRespuesta | ViajePublico)
def obtener_viaje(
    id_viaje: int,
    usuario: UsuarioAutenticado | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    """El administrador ve el viaje completo; los demás, la vista pública
    (sin bus, conductor ni creador) y solo si está PROGRAMADO o EN_CURSO."""
    viaje = _viaje_visible(db, id_viaje, usuario, ventas)
    if es_admin(usuario):
        return ViajeRespuesta.model_validate(viaje)
    return ViajePublico.model_validate(viaje)


@router.get("/viajes/{id_viaje}/sillas", response_model=list[SillaRespuesta])
def listar_sillas_viaje(
    id_viaje: int,
    usuario: UsuarioAutenticado | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """Sillas físicas del bus del viaje (la Central de tiquetes les pone el estado)."""
    _viaje_visible(db, id_viaje, usuario)
    return servicio.obtener_sillas_de_viaje(db, id_viaje)


@router.put("/viajes/{id_viaje}/bus", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def asignar_bus(
    id_viaje: int,
    datos: AsignarBus,
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    return servicio.asignar_bus(db, id_viaje, datos.id_bus, ventas)


@router.put("/viajes/{id_viaje}/conductor", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def asignar_conductor(
    id_viaje: int,
    datos: AsignarConductor,
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    return servicio.asignar_conductor(db, id_viaje, datos.id_conductor, ventas)


@router.post("/viajes/{id_viaje}/iniciar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def iniciar_viaje(
    id_viaje: int,
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    """Revisa otra vez bus y licencia, y vence las compras sin pagar del viaje."""
    return servicio.iniciar_viaje(db, id_viaje, ventas)


@router.post("/viajes/{id_viaje}/finalizar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def finalizar_viaje(
    id_viaje: int,
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    return servicio.finalizar_viaje(db, id_viaje, ventas)


@router.post("/viajes/{id_viaje}/cancelar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def cancelar_viaje(
    id_viaje: int,
    tareas: BackgroundTasks,
    db: Session = Depends(get_db),
    ventas: VentasDeViaje = Depends(get_ventas_de_viaje),
):
    """Cancela el viaje y sus tiquetes. Los reembolsos (100 %) y los correos
    salen en segundo plano, después de responder."""
    viaje = servicio.cancelar_viaje(db, id_viaje, ventas)
    tareas.add_task(_despues_de_cancelar_viaje, db.get_bind(), ventas, id_viaje)
    return viaje


def _despues_de_cancelar_viaje(conexion, ventas: VentasDeViaje, id_viaje: int) -> None:
    # Sesión propia: la de la petición ya se cerró cuando corre esta tarea.
    try:
        with Session(bind=conexion) as db:
            ventas.despues_de_cancelar_viaje(db, id_viaje)
    except Exception:
        logger.critical("CONCILIAR: falló el cierre del viaje cancelado %s (reembolsos/correos)", id_viaje, exc_info=True)
