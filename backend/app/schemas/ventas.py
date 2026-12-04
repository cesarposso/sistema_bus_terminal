"""Schemas Pydantic del dominio Ventas (JSON en camelCase, como todo el backend)."""

import re
from decimal import Decimal
from typing import Annotated

from pydantic import ConfigDict, Field, PlainSerializer, field_validator

from app.enums import EstadoCompra, EstadoSilla, EstadoTiquete, TipoDocumento, UbicacionSilla
from app.schemas.base import BaseSchema, Dinero, FechaHoraUtc
from app.schemas.identidad import _validar_nombre

MAX_PASAJEROS = 5  # igual que Compra.MAX_PASAJEROS (RN-01)

# Número decimal que puede ser 0 (reembolso del 0 %, total de una compra
# vacía, horas). Sale como número en el JSON, igual que ``Dinero``.
Numero = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]


# ------------------------------------------------------------------ entrada
class CompraCrear(BaseSchema):
    """Reservar sillas (RF-15). El precio NO viene del cliente: sale del viaje."""

    model_config = ConfigDict(extra="forbid")

    id_viaje: int = Field(gt=0)
    ids_silla: list[int] = Field(min_length=1, max_length=MAX_PASAJEROS)

    @field_validator("ids_silla")
    @classmethod
    def sin_repetidas(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("No se puede repetir una silla")
        if any(i <= 0 for i in v):
            raise ValueError("Los ids de silla deben ser positivos")
        return v


class DatosPasajero(BaseSchema):
    tipo_documento: TipoDocumento
    numero_documento: str = Field(min_length=5, max_length=30)
    nombres: str = Field(min_length=2, max_length=80)
    apellidos: str = Field(min_length=2, max_length=80)

    @field_validator("numero_documento")
    @classmethod
    def documento_alfanumerico(cls, v: str) -> str:
        if not re.fullmatch(r"[A-Za-z0-9]+", v):
            raise ValueError("El número de documento solo puede contener letras y números")
        return v.upper()

    _nombres = field_validator("nombres", "apellidos")(_validar_nombre)


class PasajeroDeTiquete(DatosPasajero):
    model_config = ConfigDict(extra="forbid")

    id_tiquete: int = Field(gt=0)


class PasajerosAsignar(BaseSchema):
    """Un pasajero por tiquete (RF-16). Se pueden mandar todos o solo algunos."""

    model_config = ConfigDict(extra="forbid")

    pasajeros: list[PasajeroDeTiquete] = Field(min_length=1, max_length=MAX_PASAJEROS)

    @field_validator("pasajeros")
    @classmethod
    def sin_repetir(cls, v: list[PasajeroDeTiquete]) -> list[PasajeroDeTiquete]:
        if len({p.id_tiquete for p in v}) != len(v):
            raise ValueError("Un tiquete aparece dos veces")
        if len({(p.tipo_documento, p.numero_documento) for p in v}) != len(v):
            raise ValueError("Un mismo pasajero no puede ocupar dos sillas")
        return v


# ------------------------------------------------------------------ salida
class SillaViajeRespuesta(BaseSchema):
    """Una silla del mapa (RF-14)."""

    id_silla: int
    numero: int
    ubicacion: UbicacionSilla
    estado: EstadoSilla


class PasajeroRespuesta(BaseSchema):
    id_pasajero: int
    tipo_documento: TipoDocumento
    numero_documento: str
    nombres: str
    apellidos: str


class CancelacionRespuesta(BaseSchema):
    id_cancelacion: int
    id_tiquete: int
    fecha_hora: FechaHoraUtc
    horas_anticipacion: Numero
    porcentaje_reembolso: Numero
    valor_reembolso: Numero
    # Estado del reembolso en Pagos (PENDIENTE, PROCESADO, FALLIDO) o None si no hay.
    estado_reembolso: str | None = None


class TiqueteRespuesta(BaseSchema):
    id_tiquete: int
    # El código solo se ve con la compra PAGADA (sirve para abordar).
    codigo: str | None = Field(validation_alias="codigo_visible", serialization_alias="codigo")
    numero_silla: int
    valor: Dinero
    estado: EstadoTiquete
    fecha_emision: FechaHoraUtc
    pasajero: PasajeroRespuesta | None
    cancelacion: CancelacionRespuesta | None


class CompraRespuesta(BaseSchema):
    id_compra: int
    id_viaje: int | None
    estado: EstadoCompra
    valor_total: Numero
    fecha_hora_creacion: FechaHoraUtc
    fecha_hora_expiracion: FechaHoraUtc
    lista_para_pagar: bool
    tiquetes: list[TiqueteRespuesta]


class SimulacionCancelacion(BaseSchema):
    """Lo que se muestra ANTES de cancelar (RF-24)."""

    id_tiquete: int
    puede_cancelarse: bool
    motivo: str | None
    horas_anticipacion: Numero
    porcentaje_reembolso: Numero
    valor_reembolso: Numero


class PasajeroVendido(BaseSchema):
    numero_silla: int
    codigo: str
    valor: Dinero
    tipo_documento: TipoDocumento
    numero_documento: str
    nombres: str
    apellidos: str


class VentasDeViajeRespuesta(BaseSchema):
    """RF-28: ventas de un viaje para el administrador."""

    id_viaje: int
    capacidad: int
    sillas_vendidas: int
    recaudo: Numero
    pasajeros: list[PasajeroVendido]
