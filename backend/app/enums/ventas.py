"""Enumeraciones del dominio Ventas."""

import enum


class EstadoSilla(str, enum.Enum):
    DISPONIBLE = "DISPONIBLE"
    RESERVADA = "RESERVADA"
    VENDIDA = "VENDIDA"
    BLOQUEADA = "BLOQUEADA"


class EstadoCompra(str, enum.Enum):
    PENDIENTE_PAGO = "PENDIENTE_PAGO"
    PAGADA = "PAGADA"
    EXPIRADA = "EXPIRADA"
    CANCELADA = "CANCELADA"


class EstadoTiquete(str, enum.Enum):
    ACTIVO = "ACTIVO"
    CANCELADO = "CANCELADO"
    USADO = "USADO"
