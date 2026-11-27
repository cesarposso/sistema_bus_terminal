from datetime import datetime

from app.schemas.base import BaseSchema


class ViajeEjemplo(BaseSchema):
    id_viaje: int
    id_ruta: int
    origen: str
    destino: str
    fecha_salida: datetime
    precio: float
    estado: str


# TODO: completar schemas de ciudades, rutas, buses, sillas, conductores y viajes según docs/mer_unificado.html.
