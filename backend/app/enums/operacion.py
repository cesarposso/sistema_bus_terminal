"""Enumeraciones del dominio Operación (rutas, flota y viajes)."""

import enum


class EstadoBus(str, enum.Enum):
    ACTIVO = "ACTIVO"
    EN_MANTENIMIENTO = "EN_MANTENIMIENTO"
    INACTIVO = "INACTIVO"


class UbicacionSilla(str, enum.Enum):
    VENTANA = "VENTANA"
    PASILLO = "PASILLO"


class EstadoConductor(str, enum.Enum):
    ACTIVO = "ACTIVO"
    SUSPENDIDO = "SUSPENDIDO"
    RETIRADO = "RETIRADO"


class CategoriaLicencia(str, enum.Enum):
    C1 = "C1"
    C2 = "C2"
    C3 = "C3"


class EstadoViaje(str, enum.Enum):
    PROGRAMADO = "PROGRAMADO"
    EN_CURSO = "EN_CURSO"
    FINALIZADO = "FINALIZADO"
    CANCELADO = "CANCELADO"
