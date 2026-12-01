"""Enumeraciones del dominio Identidad (usuarios y roles)."""

import enum


class Rol(str, enum.Enum):
    CLIENTE = "CLIENTE"
    ADMINISTRADOR = "ADMINISTRADOR"


class EstadoUsuario(str, enum.Enum):
    ACTIVO = "ACTIVO"
    INACTIVO = "INACTIVO"
    BLOQUEADO = "BLOQUEADO"
