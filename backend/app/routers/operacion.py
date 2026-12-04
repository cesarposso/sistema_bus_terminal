"""Endpoints del dominio Operación. Prefijo final: /api/v1/operacion

El router solo "traduce" HTTP <-> servicio: recibe el JSON ya validado por el
schema, llama al servicio y convierte los errores de negocio en códigos HTTP
(404 si no existe, 409 si rompe una regla).
"""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import es_admin, requiere_admin, usuario_opcional
from app.enums import EstadoViaje
from app.models.identidad import Usuario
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
from app.services.operacion import NoEncontradoError, ReglaNegocioError

router = APIRouter(prefix="/operacion", tags=["operacion"])

ERRORES = (NoEncontradoError, ReglaNegocioError)

# Endpoints de escritura y del panel interno: solo ADMINISTRADOR (token Bearer).
# Quedan públicos: consultar ciudades, rutas y buscar viajes con sus sillas.
SOLO_ADMIN = Depends(requiere_admin)

# Viajes que un cliente o visitante puede consultar. Los CANCELADOS y FINALIZADOS
# solo los ve el administrador (antes cualquiera podía recorrer los ids).
ESTADOS_PUBLICOS = (EstadoViaje.PROGRAMADO, EstadoViaje.EN_CURSO)


def _viaje_visible(db: Session, id_viaje: int, usuario: Usuario | None):
    viaje = servicio.obtener_viaje(db, id_viaje)
    if not es_admin(usuario) and viaje.estado not in ESTADOS_PUBLICOS:
        # 404 y no 403: al visitante no se le confirma que ese viaje existe.
        raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    return viaje


def _a_http(error: Exception) -> HTTPException:
    if isinstance(error, NoEncontradoError):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail=str(error))
    return HTTPException(status.HTTP_409_CONFLICT, detail=str(error))


# ===================================================================== Ciudades
@router.post("/ciudades", response_model=CiudadRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def crear_ciudad(datos: CiudadCrear, db: Session = Depends(get_db)):
    try:
        return servicio.crear_ciudad(db, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/ciudades", response_model=list[CiudadRespuesta])
def listar_ciudades(db: Session = Depends(get_db)):
    return servicio.listar_ciudades(db)


# ======================================================================== Rutas
@router.post("/rutas", response_model=RutaRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def crear_ruta(datos: RutaCrear, db: Session = Depends(get_db)):
    try:
        return servicio.crear_ruta(db, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/rutas", response_model=list[RutaRespuesta])
def listar_rutas(
    incluir_inactivas: bool = Query(default=False, alias="incluirInactivas"),
    usuario: Usuario | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """Rutas activas. ``incluirInactivas=true`` solo para ADMINISTRADOR."""
    if incluir_inactivas and not es_admin(usuario):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Solo un administrador puede ver rutas inactivas")
    return servicio.listar_rutas(db, solo_activas=not incluir_inactivas)


@router.get("/rutas/{id_ruta}", response_model=RutaRespuesta)
def obtener_ruta(
    id_ruta: int,
    usuario: Usuario | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    try:
        ruta = servicio.obtener_ruta(db, id_ruta)
        if not ruta.activa and not es_admin(usuario):
            raise NoEncontradoError(f"Ruta {id_ruta} no encontrada")
        return ruta
    except ERRORES as error:
        raise _a_http(error) from error


@router.put("/rutas/{id_ruta}", response_model=RutaRespuesta, dependencies=[SOLO_ADMIN])
def modificar_ruta(id_ruta: int, datos: RutaModificar, db: Session = Depends(get_db)):
    try:
        return servicio.modificar_ruta(db, id_ruta, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.post("/rutas/{id_ruta}/desactivar", response_model=RutaRespuesta, dependencies=[SOLO_ADMIN])
def desactivar_ruta(id_ruta: int, db: Session = Depends(get_db)):
    try:
        return servicio.desactivar_ruta(db, id_ruta)
    except ERRORES as error:
        raise _a_http(error) from error


# ======================================================================= Buses
@router.post("/buses", response_model=BusRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def registrar_bus(datos: BusCrear, db: Session = Depends(get_db)):
    """Registra el bus y crea automáticamente sus sillas (1..capacidad)."""
    try:
        return servicio.registrar_bus(db, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/buses", response_model=list[BusRespuesta], dependencies=[SOLO_ADMIN])
def listar_buses(db: Session = Depends(get_db)):
    return servicio.listar_buses(db)


@router.get("/buses/{id_bus}", response_model=BusRespuesta, dependencies=[SOLO_ADMIN])
def obtener_bus(id_bus: int, db: Session = Depends(get_db)):
    try:
        return servicio.obtener_bus(db, id_bus)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/buses/{id_bus}/sillas", response_model=list[SillaRespuesta], dependencies=[SOLO_ADMIN])
def listar_sillas_bus(id_bus: int, db: Session = Depends(get_db)):
    try:
        return servicio.obtener_bus(db, id_bus).sillas
    except ERRORES as error:
        raise _a_http(error) from error


@router.patch("/buses/{id_bus}/estado", response_model=BusRespuesta, dependencies=[SOLO_ADMIN])
def cambiar_estado_bus(id_bus: int, datos: CambiarEstadoBus, db: Session = Depends(get_db)):
    try:
        return servicio.cambiar_estado_bus(db, id_bus, datos.estado)
    except ERRORES as error:
        raise _a_http(error) from error


# ================================================================= Conductores
@router.post("/conductores", response_model=ConductorRespuesta, status_code=status.HTTP_201_CREATED, dependencies=[SOLO_ADMIN])
def registrar_conductor(datos: ConductorCrear, db: Session = Depends(get_db)):
    try:
        return servicio.registrar_conductor(db, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/conductores", response_model=list[ConductorRespuesta], dependencies=[SOLO_ADMIN])
def listar_conductores(db: Session = Depends(get_db)):
    return servicio.listar_conductores(db)


@router.get("/conductores/{id_conductor}", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def obtener_conductor(id_conductor: int, db: Session = Depends(get_db)):
    try:
        return servicio.obtener_conductor(db, id_conductor)
    except ERRORES as error:
        raise _a_http(error) from error


@router.patch("/conductores/{id_conductor}", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def actualizar_conductor(id_conductor: int, datos: ConductorActualizar, db: Session = Depends(get_db)):
    try:
        return servicio.actualizar_conductor(db, id_conductor, datos)
    except ERRORES as error:
        raise _a_http(error) from error


@router.patch("/conductores/{id_conductor}/estado", response_model=ConductorRespuesta, dependencies=[SOLO_ADMIN])
def cambiar_estado_conductor(id_conductor: int, datos: CambiarEstadoConductor, db: Session = Depends(get_db)):
    try:
        return servicio.cambiar_estado_conductor(db, id_conductor, datos.estado)
    except ERRORES as error:
        raise _a_http(error) from error


# ======================================================================= Viajes
@router.post("/viajes", response_model=ViajeRespuesta, status_code=status.HTTP_201_CREATED)
def programar_viaje(
    datos: ViajeCrear,
    admin: Usuario = Depends(requiere_admin),
    db: Session = Depends(get_db),
):
    """Programa un viaje. Bus y conductor son opcionales aquí (se pueden asignar después).

    El administrador creador se toma del token, no del JSON.
    """
    try:
        return servicio.programar_viaje(db, datos, admin.id_usuario)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/viajes", response_model=list[ViajeRespuesta], dependencies=[SOLO_ADMIN])
def listar_viajes(
    estado: EstadoViaje | None = None,
    id_ruta: int | None = Query(default=None, alias="idRuta", gt=0),
    db: Session = Depends(get_db),
):
    """Listado para el panel del administrador (filtros opcionales)."""
    return servicio.listar_viajes(db, estado, id_ruta)


# OJO: esta ruta va ANTES de /viajes/{id_viaje}; si no, FastAPI intentaría
# leer "buscar" como si fuera un id.
@router.get("/viajes/buscar", response_model=list[ViajePublico])
def buscar_viajes(
    id_origen: int = Query(alias="idOrigen", gt=0),
    id_destino: int = Query(alias="idDestino", gt=0),
    fecha: date = Query(description="Día del viaje en hora de Colombia, ej. 2026-12-01"),
    db: Session = Depends(get_db),
):
    """Búsqueda del cliente: viajes que se pueden comprar ese día."""
    return servicio.buscar_viajes_disponibles(db, id_origen, id_destino, fecha)


@router.get("/viajes/{id_viaje}", response_model=ViajeRespuesta | ViajePublico)
def obtener_viaje(
    id_viaje: int,
    usuario: Usuario | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """El administrador ve el viaje completo; los demás, la vista pública
    (sin bus, conductor ni creador) y solo si está PROGRAMADO o EN_CURSO."""
    try:
        viaje = _viaje_visible(db, id_viaje, usuario)
    except ERRORES as error:
        raise _a_http(error) from error
    if es_admin(usuario):
        return ViajeRespuesta.model_validate(viaje)
    return ViajePublico.model_validate(viaje)


@router.get("/viajes/{id_viaje}/sillas", response_model=list[SillaRespuesta])
def listar_sillas_viaje(
    id_viaje: int,
    usuario: Usuario | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """Sillas físicas del bus del viaje (la Central de tiquetes les pone el estado)."""
    try:
        _viaje_visible(db, id_viaje, usuario)
        return servicio.obtener_sillas_de_viaje(db, id_viaje)
    except ERRORES as error:
        raise _a_http(error) from error


@router.put("/viajes/{id_viaje}/bus", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def asignar_bus(id_viaje: int, datos: AsignarBus, db: Session = Depends(get_db)):
    try:
        return servicio.asignar_bus(db, id_viaje, datos.id_bus)
    except ERRORES as error:
        raise _a_http(error) from error


@router.put("/viajes/{id_viaje}/conductor", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def asignar_conductor(id_viaje: int, datos: AsignarConductor, db: Session = Depends(get_db)):
    try:
        return servicio.asignar_conductor(db, id_viaje, datos.id_conductor)
    except ERRORES as error:
        raise _a_http(error) from error


@router.post("/viajes/{id_viaje}/iniciar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def iniciar_viaje(id_viaje: int, db: Session = Depends(get_db)):
    try:
        return servicio.iniciar_viaje(db, id_viaje)
    except ERRORES as error:
        raise _a_http(error) from error


@router.post("/viajes/{id_viaje}/finalizar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def finalizar_viaje(id_viaje: int, db: Session = Depends(get_db)):
    try:
        return servicio.finalizar_viaje(db, id_viaje)
    except ERRORES as error:
        raise _a_http(error) from error


@router.post("/viajes/{id_viaje}/cancelar", response_model=ViajeRespuesta, dependencies=[SOLO_ADMIN])
def cancelar_viaje(id_viaje: int, db: Session = Depends(get_db)):
    try:
        return servicio.cancelar_viaje(db, id_viaje)
    except ERRORES as error:
        raise _a_http(error) from error
