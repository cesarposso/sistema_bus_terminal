"""Piezas comunes de todos los schemas (JSON en camelCase, dinero y fechas)."""

import re
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PlainSerializer
from pydantic.alias_generators import to_camel

from app.core.tiempo import a_utc


class BaseSchema(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


# Dinero: Decimal en Python (exacto) y número en el JSON. Lo usan todos los dominios.
Dinero = Annotated[
    Decimal,
    Field(gt=0, max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]

# Fecha y hora que SIEMPRE sale en UTC con zona (ej. "2026-12-01T13:30:00Z").
# SQLite devuelve fechas sin zona: sin esto el JSON saldría sin la "Z" final y
# el navegador la leería como hora local.
FechaHoraUtc = Annotated[datetime, AfterValidator(a_utc)]

# Letras de cualquier idioma (con tildes y ñ), separadas por espacio, apóstrofo,
# guion o punto. Ej.: "María José", "D'Angelo", "Pérez-Gómez", "Jr.".
_PATRON_NOMBRE = re.compile(r"[^\W\d_]+(?:[ '.\-]+[^\W\d_]+)*\.?")


def _validar_nombre(v: str) -> str:
    """Evita guardar HTML o scripts en nombres (ej. ``<script>``).

    React ya escapa el texto, pero estos nombres saldrán en correos y PDFs de
    tiquetes: si allí no se escapan, sería una inyección de HTML/XSS.
    """
    v = " ".join(v.split())  # quita espacios repetidos y de los extremos
    # El largo se vuelve a revisar DESPUÉS de quitar espacios: "  A  " cumplía
    # min_length=2 por los espacios, pero el nombre real era de 1 letra.
    if len(v) < 2:
        raise ValueError("Debe tener al menos 2 letras")
    if not _PATRON_NOMBRE.fullmatch(v):
        raise ValueError("Solo se permiten letras, espacios, apóstrofos, guiones y puntos")
    return v


def _validar_telefono(v: str) -> str:
    v = v.strip()
    if not re.fullmatch(r"\+?[0-9 ]+", v):
        raise ValueError("El teléfono solo puede contener números, espacios y un '+' inicial")
    if sum(c.isdigit() for c in v) < 7:
        raise ValueError("El teléfono debe tener al menos 7 dígitos")
    return v


def _validar_documento_alfanumerico(v: str) -> str:
    v = v.strip()
    if not re.fullmatch(r"[A-Za-z0-9]+", v):
        raise ValueError("El número de documento solo puede contener letras y números")
    return v.upper()
