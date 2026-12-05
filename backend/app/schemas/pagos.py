"""Schemas Pydantic del dominio Pagos."""

from pydantic import ConfigDict, Field

from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.schemas.base import BaseSchema, Dinero, FechaHoraUtc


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
    id_cancelacion: int | None  # None = devolución completa de una compra no confirmada
    valor: Dinero
    fecha_solicitud: FechaHoraUtc
    fecha_procesado: FechaHoraUtc | None
    estado: EstadoReembolso
    referencia_pasarela: str | None
    motivo_fallo: str | None
    intentos: int


class PagoRespuesta(BaseSchema):
    id_pago: int
    id_compra: int
    metodo: MetodoPago
    valor: Dinero
    fecha_hora: FechaHoraUtc
    estado: EstadoPago
    referencia_pasarela: str | None
    codigo_autorizacion: str | None
    motivo_rechazo: str | None
    reembolsos: list[ReembolsoRespuesta] = []
