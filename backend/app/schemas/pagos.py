"""Schemas Pydantic del dominio Pagos."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import ConfigDict, Field, PlainSerializer

from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.schemas.base import BaseSchema

# Dinero: Decimal en Python (exacto)
Dinero = Annotated[
    Decimal,
    Field(gt=0, max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]


class PagoCrear(BaseSchema):
    """Lo que manda el cliente para pagar.

    NO lleva ``valor``: el total se toma de la compra guardada en Ventas. Si el
    frontend lo sigue enviando, se rechaza con 422 (``extra="forbid"``) para que
    nadie crea que ese valor se usa.
    """

    model_config = ConfigDict(extra="forbid")

    id_compra: int = Field(gt=0)
    metodo: MetodoPago


class ReembolsoRespuesta(BaseSchema):
    id_reembolso: int
    id_pago: int
    id_cancelacion: int
    valor: Dinero
    fecha_solicitud: datetime
    fecha_procesado: datetime | None
    estado: EstadoReembolso
    referencia_pasarela: str | None
    motivo_fallo: str | None


class PagoRespuesta(BaseSchema):
    id_pago: int
    id_compra: int
    metodo: MetodoPago
    valor: Dinero
    fecha_hora: datetime
    estado: EstadoPago
    referencia_pasarela: str | None
    codigo_autorizacion: str | None
    motivo_rechazo: str | None
    reembolsos: list[ReembolsoRespuesta] = []
