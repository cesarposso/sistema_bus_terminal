"""Schemas Pydantic del dominio Operación.

Un *schema* es el "molde" del JSON que entra o sale de la API. Pydantic revisa
los tipos y las reglas simples (mayor que 0, largo máximo, formato de placa...)
ANTES de que el código llegue al servicio. Si algo no cumple, FastAPI responde
422 automáticamente.

Convención del equipo: en Python se escribe snake_case y en el JSON sale
camelCase (lo hace ``BaseSchema``).
"""

from datetime import date
from decimal import Decimal
from typing import Annotated

from pydantic import AwareDatetime, BeforeValidator, Field, PlainSerializer, field_validator

from app.enums import (
    CategoriaLicencia,
    EstadoBus,
    EstadoConductor,
    EstadoViaje,
    TipoDocumento,
    UbicacionSilla,
)
from app.schemas.base import (
    BaseSchema,
    Dinero,
    FechaHoraUtc,
    _validar_documento_alfanumerico,
    _validar_nombre,
    _validar_telefono,
)
Kilometros = Annotated[
    Decimal,
    Field(gt=0, max_digits=8, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]
# Texto sin espacios sobrantes y en MAYÚSCULAS (placas, licencias).
TextoMayuscula = Annotated[str, BeforeValidator(lambda v: v.strip().upper() if isinstance(v, str) else v)]
Texto = Annotated[str, BeforeValidator(lambda v: v.strip() if isinstance(v, str) else v)]


# ---------------------------------------------------------------------- Ciudad
class CiudadCrear(BaseSchema):
    nombre: Texto = Field(min_length=2, max_length=80)
    departamento: Texto = Field(min_length=2, max_length=80)


class CiudadRespuesta(BaseSchema):
    id_ciudad: int
    nombre: str
    departamento: str


# ------------------------------------------------------------------------ Ruta
class RutaModificar(BaseSchema):
    distancia_km: Kilometros
    duracion_estimada_min: int = Field(gt=0, le=72 * 60)
    precio_base: Dinero


class RutaCrear(RutaModificar):
    id_ciudad_origen: int = Field(gt=0)
    id_ciudad_destino: int = Field(gt=0)


class RutaRespuesta(BaseSchema):
    id_ruta: int
    id_ciudad_origen: int
    id_ciudad_destino: int
    ciudad_origen: CiudadRespuesta
    ciudad_destino: CiudadRespuesta
    distancia_km: Kilometros
    duracion_estimada_min: int
    precio_base: Dinero
    activa: bool


# ------------------------------------------------------------------ Bus/Silla
class BusCrear(BaseSchema):
    # Placa colombiana de servicio público: 3 letras + 3 números (ej. "SXT123").
    placa: TextoMayuscula = Field(pattern=r"^[A-Z]{3}\d{3}$")
    numero_interno: TextoMayuscula = Field(min_length=1, max_length=20)
    marca: Texto = Field(min_length=2, max_length=50)
    modelo: int = Field(ge=1990, le=2100, description="Año del modelo")
    capacidad: int = Field(ge=4, le=60)


class CambiarEstadoBus(BaseSchema):
    estado: EstadoBus


class SillaRespuesta(BaseSchema):
    id_silla: int
    numero: int
    ubicacion: UbicacionSilla


class BusRespuesta(BaseSchema):
    id_bus: int
    placa: str
    numero_interno: str
    marca: str
    modelo: int
    capacidad: int
    estado: EstadoBus


# ------------------------------------------------------------------- Conductor
class ConductorCrear(BaseSchema):
    tipo_documento: TipoDocumento
    numero_documento: Texto = Field(min_length=5, max_length=20)
    nombres: Texto = Field(min_length=2, max_length=80)
    apellidos: Texto = Field(min_length=2, max_length=80)
    telefono: Texto = Field(min_length=7, max_length=20)
    numero_licencia: TextoMayuscula = Field(min_length=5, max_length=30)
    categoria_licencia: CategoriaLicencia
    fecha_vencimiento_licencia: date

    _documento = field_validator("numero_documento")(_validar_documento_alfanumerico)
    _nombres = field_validator("nombres", "apellidos")(_validar_nombre)
    _telefono = field_validator("telefono")(_validar_telefono)


class ConductorActualizar(BaseSchema):
    tipo_documento: TipoDocumento | None = None
    numero_documento: Texto | None = Field(default=None, min_length=5, max_length=20)
    nombres: Texto | None = Field(default=None, min_length=2, max_length=80)
    apellidos: Texto | None = Field(default=None, min_length=2, max_length=80)
    telefono: Texto | None = Field(default=None, min_length=7, max_length=20)
    numero_licencia: TextoMayuscula | None = Field(default=None, min_length=5, max_length=30)
    categoria_licencia: CategoriaLicencia | None = None
    fecha_vencimiento_licencia: date | None = None

    @field_validator("numero_documento")
    @classmethod
    def validar_doc_opcional(cls, v: str | None) -> str | None:
        return None if v is None else _validar_documento_alfanumerico(v)

    @field_validator("nombres", "apellidos")
    @classmethod
    def validar_nombre_opcional(cls, v: str | None) -> str | None:
        return None if v is None else _validar_nombre(v)

    @field_validator("telefono")
    @classmethod
    def validar_telefono_opcional(cls, v: str | None) -> str | None:
        return None if v is None else _validar_telefono(v)


class CambiarEstadoConductor(BaseSchema):
    estado: EstadoConductor


class ConductorRespuesta(BaseSchema):
    id_conductor: int
    tipo_documento: TipoDocumento
    numero_documento: str
    nombres: str
    apellidos: str
    telefono: str
    numero_licencia: str
    categoria_licencia: CategoriaLicencia
    fecha_vencimiento_licencia: date
    estado: EstadoConductor


# ----------------------------------------------------------------------- Viaje
class ViajeCrear(BaseSchema):
    id_ruta: int = Field(gt=0)
    # AwareDatetime obliga a mandar la zona horaria: "2026-12-01T08:30:00-05:00" o "...Z".
    fecha_hora_salida: AwareDatetime
    precio: Dinero | None = Field(default=None, description="Si no se envía se usa el precio base de la ruta")
    id_bus: int | None = Field(default=None, gt=0)
    id_conductor: int | None = Field(default=None, gt=0)

    @field_validator("fecha_hora_salida")
    @classmethod
    def anio_razonable(cls, v):
        # Un año 9999 hacía fallar el cálculo de la llegada con error 500.
        if not 2020 <= v.year <= 2100:
            raise ValueError("La fecha de salida debe estar entre 2020 y 2100")
        return v


class AsignarBus(BaseSchema):
    id_bus: int = Field(gt=0)


class AsignarConductor(BaseSchema):
    id_conductor: int = Field(gt=0)


class ViajePublico(BaseSchema):
    """Lo que ve un cliente o visitante: sin datos internos de la operación."""

    id_viaje: int
    id_ruta: int
    origen: str
    destino: str
    fecha_hora_salida: FechaHoraUtc
    fecha_hora_llegada_estimada: FechaHoraUtc
    precio: Dinero
    estado: EstadoViaje
    cupos_disponibles: int | None = None
    capacidad_total: int | None = None
    placa_bus: str | None = None


class ViajeRespuesta(ViajePublico):
    """Vista completa del administrador (panel): incluye bus, conductor y creador."""

    id_bus: int | None
    id_conductor: int | None
    id_admin_creador: int
