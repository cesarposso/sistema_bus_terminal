"""Modelos SQLAlchemy del dominio Operación (rutas, flota y despachos).

Clases del MER unificado:

- ``Ciudad``: catálogo de ciudades (evita "Bogota" vs "Bogotá").
- ``Ruta``: trayecto origen -> destino con distancia, duración y precio base.
- ``Bus`` y ``Silla``: la flota. Al registrar un bus se crean sus sillas.
- ``Conductor``: quien maneja el bus. NO es un Usuario (no inicia sesión).
- ``Viaje``: una salida concreta de una ruta, en una fecha y hora, con un bus
  y un conductor asignados.

Todas las llaves de este archivo son FK reales porque las tablas son del mismo
dominio. La única REF es ``Viaje.id_admin_creador`` (el usuario vive en Identidad).
"""

import enum
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.restricciones import positivo, valor_de_enum
from app.enums import (
    CategoriaLicencia,
    EstadoBus,
    EstadoConductor,
    EstadoViaje,
    TipoDocumento,
    UbicacionSilla,
)


def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


def a_utc(momento: datetime) -> datetime:
    """Devuelve la fecha en UTC con zona horaria.

    SQLite (la base de las pruebas) devuelve las fechas SIN zona horaria; como
    siempre guardamos en UTC, a una fecha sin zona se le pone UTC.
    """
    if momento.tzinfo is None:
        return momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(timezone.utc)


# Estados en los que un viaje "ocupa" al bus y al conductor.
ESTADOS_QUE_OCUPAN = (EstadoViaje.PROGRAMADO, EstadoViaje.EN_CURSO)


def _enum(tipo: type[enum.Enum]) -> Enum:
    # Igual que en Pagos: VARCHAR; el CHECK de valores va en __table_args__.
    return Enum(tipo, native_enum=False, length=20, validate_strings=True)


# ----------------------------------------------------------------------- tablas
class Ciudad(Base):
    __tablename__ = "ciudades"
    __table_args__ = (UniqueConstraint("nombre", "departamento", name="uq_ciudad_nombre_departamento"),)

    id_ciudad: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(80))
    departamento: Mapped[str] = mapped_column(String(80))


class Ruta(Base):
    __tablename__ = "rutas"
    __table_args__ = (
        UniqueConstraint("id_ciudad_origen", "id_ciudad_destino", name="uq_ruta_origen_destino"),
        CheckConstraint("id_ciudad_origen <> id_ciudad_destino", name="ck_ruta_origen_distinto_destino"),
        positivo("rutas", "precio_base"),
        positivo("rutas", "distancia_km"),
        positivo("rutas", "duracion_estimada_min"),
    )

    id_ruta: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_ciudad_origen: Mapped[int] = mapped_column(ForeignKey("ciudades.id_ciudad"), index=True)
    id_ciudad_destino: Mapped[int] = mapped_column(ForeignKey("ciudades.id_ciudad"), index=True)
    distancia_km: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    duracion_estimada_min: Mapped[int] = mapped_column(Integer)
    precio_base: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    activa: Mapped[bool] = mapped_column(Boolean, default=True)

    # lazy="joined": al traer la ruta se traen también sus ciudades en la misma consulta.
    ciudad_origen: Mapped[Ciudad] = relationship(foreign_keys=[id_ciudad_origen], lazy="joined")
    ciudad_destino: Mapped[Ciudad] = relationship(foreign_keys=[id_ciudad_destino], lazy="joined")

    def modificar(self, distancia_km: Decimal, duracion_min: int, precio_base: Decimal) -> None:
        self.distancia_km = distancia_km
        self.duracion_estimada_min = duracion_min
        self.precio_base = precio_base

    def desactivar(self) -> None:
        self.activa = False


class Bus(Base):
    __tablename__ = "buses"
    __table_args__ = (
        positivo("buses", "capacidad"),
        valor_de_enum("buses", "estado", EstadoBus),
    )

    id_bus: Mapped[int] = mapped_column(Integer, primary_key=True)
    placa: Mapped[str] = mapped_column(String(10), unique=True)
    numero_interno: Mapped[str] = mapped_column(String(20), unique=True)
    marca: Mapped[str] = mapped_column(String(50))
    modelo: Mapped[int] = mapped_column(Integer)  # año del modelo, ej. 2022
    capacidad: Mapped[int] = mapped_column(Integer)
    estado: Mapped[EstadoBus] = mapped_column(_enum(EstadoBus), default=EstadoBus.ACTIVO)

    # Composición: si se borra el bus se borran sus sillas.
    sillas: Mapped[list["Silla"]] = relationship(
        back_populates="bus", cascade="all, delete-orphan", order_by="Silla.numero"
    )

    def generar_sillas(self) -> None:
        """Crea las sillas 1..capacidad.

        Se asume la distribución típica 2 + 2 por fila: en cada fila de 4 la
        primera y la última silla van a la ventana y las del medio al pasillo.
        """
        for numero in range(1, self.capacidad + 1):
            posicion_en_fila = numero % 4  # 1, 2, 3, 0
            ubicacion = UbicacionSilla.VENTANA if posicion_en_fila in (1, 0) else UbicacionSilla.PASILLO
            self.sillas.append(Silla(numero=numero, ubicacion=ubicacion))

    def cambiar_estado(self, estado: EstadoBus) -> None:
        self.estado = estado


class Silla(Base):
    __tablename__ = "sillas"
    __table_args__ = (
        UniqueConstraint("id_bus", "numero", name="uq_silla_bus_numero"),
        positivo("sillas", "numero"),
        valor_de_enum("sillas", "ubicacion", UbicacionSilla),
    )

    id_silla: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_bus: Mapped[int] = mapped_column(ForeignKey("buses.id_bus"), index=True)
    numero: Mapped[int] = mapped_column(Integer)
    ubicacion: Mapped[UbicacionSilla] = mapped_column(_enum(UbicacionSilla))

    bus: Mapped[Bus] = relationship(back_populates="sillas")


class Conductor(Base):
    __tablename__ = "conductores"
    __table_args__ = (
        valor_de_enum("conductores", "tipo_documento", TipoDocumento),
        valor_de_enum("conductores", "categoria_licencia", CategoriaLicencia),
        valor_de_enum("conductores", "estado", EstadoConductor),
    )

    id_conductor: Mapped[int] = mapped_column(Integer, primary_key=True)
    tipo_documento: Mapped[TipoDocumento] = mapped_column(_enum(TipoDocumento))
    numero_documento: Mapped[str] = mapped_column(String(20), unique=True)
    nombres: Mapped[str] = mapped_column(String(80))
    apellidos: Mapped[str] = mapped_column(String(80))
    telefono: Mapped[str] = mapped_column(String(20))
    numero_licencia: Mapped[str] = mapped_column(String(30), unique=True)
    categoria_licencia: Mapped[CategoriaLicencia] = mapped_column(_enum(CategoriaLicencia))
    fecha_vencimiento_licencia: Mapped[date] = mapped_column(Date)
    estado: Mapped[EstadoConductor] = mapped_column(_enum(EstadoConductor), default=EstadoConductor.ACTIVO)

    def licencia_vigente(self, fecha: date) -> bool:
        return self.fecha_vencimiento_licencia >= fecha

    def actualizar_datos(self, telefono: str | None, vencimiento: date | None) -> None:
        if telefono is not None:
            self.telefono = telefono
        if vencimiento is not None:
            self.fecha_vencimiento_licencia = vencimiento


class Viaje(Base):
    __tablename__ = "viajes"
    __table_args__ = (
        positivo("viajes", "precio"),
        valor_de_enum("viajes", "estado", EstadoViaje),
    )

    id_viaje: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_ruta: Mapped[int] = mapped_column(ForeignKey("rutas.id_ruta"), index=True)
    # Bus y conductor pueden asignarse después de programar el viaje (asignarBus/asignarConductor).
    id_bus: Mapped[int | None] = mapped_column(ForeignKey("buses.id_bus"), index=True)
    id_conductor: Mapped[int | None] = mapped_column(ForeignKey("conductores.id_conductor"), index=True)
    id_admin_creador: Mapped[int] = mapped_column(Integer)  # REF -> identidad.usuarios
    fecha_hora_salida: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    fecha_hora_llegada_estimada: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    precio: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    estado: Mapped[EstadoViaje] = mapped_column(_enum(EstadoViaje), default=EstadoViaje.PROGRAMADO)

    ruta: Mapped[Ruta] = relationship(lazy="joined")
    bus: Mapped[Bus | None] = relationship()
    conductor: Mapped[Conductor | None] = relationship()

    # ---- datos calculados que se muestran en la respuesta JSON
    @property
    def origen(self) -> str:
        return self.ruta.ciudad_origen.nombre

    @property
    def destino(self) -> str:
        return self.ruta.ciudad_destino.nombre

    # ---- reglas del propio viaje
    def horas_para_salida(self, momento: datetime) -> Decimal:
        """Horas que faltan para salir. Ventas la usa para la política de cancelación."""
        segundos = (a_utc(self.fecha_hora_salida) - a_utc(momento)).total_seconds()
        return (Decimal(segundos) / Decimal(3600)).quantize(Decimal("0.01"))

    def se_cruza_con(self, inicio: datetime, fin: datetime) -> bool:
        """True si este viaje se solapa con el intervalo [inicio, fin)."""
        return a_utc(self.fecha_hora_salida) < a_utc(fin) and a_utc(inicio) < a_utc(self.fecha_hora_llegada_estimada)

    def recalcular_llegada(self) -> None:
        duracion = timedelta(minutes=self.ruta.duracion_estimada_min)
        self.fecha_hora_llegada_estimada = a_utc(self.fecha_hora_salida) + duracion

    def cancelar(self) -> None:
        self.estado = EstadoViaje.CANCELADO
