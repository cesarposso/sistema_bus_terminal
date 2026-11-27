from fastapi import APIRouter

from app.schemas.operacion import ViajeEjemplo
from app.services import operacion as operacion_service

router = APIRouter(prefix="/operacion", tags=["operacion"])


@router.get("/viajes", response_model=list[ViajeEjemplo])
def listar_viajes() -> list[ViajeEjemplo]:
    return operacion_service.listar_viajes_ejemplo()


# TODO: endpoints de ciudades, rutas, buses, sillas, conductores y viajes.
