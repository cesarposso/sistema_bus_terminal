"""Piezas comunes de todos los schemas (JSON en camelCase, dinero y fechas)."""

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
