"""Piezas reutilizables de los modelos: columnas enum y restricciones CHECK.

La API ya valida con Pydantic (``gt=0``, enums), pero la base de datos es la
última línea de defensa: si alguien inserta desde pgAdmin, un script o un bug
futuro se salta el schema, PostgreSQL rechaza el dato inválido.

Los nombres (``ck_<tabla>_<columna>...``) son fijos porque la migración
``a7c3e91f5b20_restricciones_seguridad`` los usa para crearlos y borrarlos.
"""

import enum

from sqlalchemy import CheckConstraint, Enum


def columna_enum(tipo: type[enum.Enum]) -> Enum:
    """Enum guardado como VARCHAR(20) (``native_enum=False``), igual en todos los dominios.

    El CHECK de valores permitidos va aparte, con ``valor_de_enum`` en ``__table_args__``.
    """
    return Enum(tipo, native_enum=False, length=20, validate_strings=True)


def valor_de_enum(tabla: str, columna: str, tipo: type[enum.Enum]) -> CheckConstraint:
    """La columna solo acepta los valores del enum (SQLAlchemy 2 no crea este CHECK solo)."""
    valores = ", ".join(f"'{miembro.value}'" for miembro in tipo)
    return CheckConstraint(f"{columna} IN ({valores})", name=f"ck_{tabla}_{columna}_valido")


def positivo(tabla: str, columna: str) -> CheckConstraint:
    return CheckConstraint(f"{columna} > 0", name=f"ck_{tabla}_{columna}_positivo")
