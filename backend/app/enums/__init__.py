"""Enumeraciones (listas de valores fijos) de todo el sistema.

Están separadas de los modelos para que cualquier dominio las pueda reutilizar
sin depender de las tablas de otro. Por ejemplo, ``TipoDocumento`` lo usan el
Conductor (Operación) y el Usuario (Identidad).

Uso:  from app.enums import EstadoViaje, TipoDocumento
"""

from app.enums.comunes import TipoDocumento
from app.enums.identidad import EstadoUsuario, Rol
from app.enums.operacion import (
    CategoriaLicencia,
    EstadoBus,
    EstadoConductor,
    EstadoViaje,
    UbicacionSilla,
)
from app.enums.pagos import EstadoPago, EstadoReembolso, MetodoPago
from app.enums.ventas import EstadoCompra, EstadoSilla, EstadoTiquete

__all__ = [
    "CategoriaLicencia",
    "EstadoBus",
    "EstadoCompra",
    "EstadoConductor",
    "EstadoPago",
    "EstadoReembolso",
    "EstadoSilla",
    "EstadoTiquete",
    "EstadoUsuario",
    "EstadoViaje",
    "MetodoPago",
    "Rol",
    "TipoDocumento",
    "UbicacionSilla",
]
