"""Schemas Pydantic del dominio Pagos."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import Field, PlainSerializer

from app.models.pagos import EstadoPago, EstadoReembolso, MetodoPago
from app.schemas.base import BaseSchema

# Dinero: Decimal en Python (exacto)
Dinero = Annotated[
    Decimal,
    Field(gt=0, max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]


class PagoCrear(BaseSchema):
    id_compra: int = Field(gt=0)
    valor: Dinero
    metodo: MetodoPago


class ReembolsoCrear(BaseSchema):
    id_cancelacion: int = Field(gt=0)
    valor: Dinero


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
