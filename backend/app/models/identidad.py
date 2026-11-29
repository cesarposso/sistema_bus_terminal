# TODO: modelos SQLAlchemy del dominio identidad (usuarios, roles, tokens).

import enum
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)

class Rol(str,enum.Enum):
    CLIENTE = "CLIENTE"
    ADMINISTRADOR = "ADMINISTRADOR"


class EstadoUsuario(str,enum.Enum):
    ACTIVO = "ACTIVO"
    INACTIVO = "INACTIVO"
    BLOQUEADO = "BLOQUEADO"


class TipoDeDocumento():
    CC = "CC"
    CE = "CE"
    TI = "TI"
    PASAPORTE = "PASAPORTE"
    PPT = "PPT"


def _enum(tipo: type[enum.Enum]) -> Enum:
 # native_enum=False -> se guarda como VARCHAR + CHECK; funciona igual en SQLite y PostgreSQL.
    return Enum(tipo, native_enum=False, length=20, validate_strings=True)

class usuario(Base):
    __tablename__ = "usuarios"
    id_usuario = Mapped[int] = mapped_column(Integer,primary_key=True)
    tipoDeDocumento = Mapped[TipoDeDocumento] = mapped_column(_enum(TipoDeDocumento))
    numeroDocumento = Mapped[String] = mapped_column(String(30), nullable=False, unique=True)
    nombres = Mapped[String] = mapped_column(String(30), nullable=False)
    apellidos = Mapped[String] = mapped_column(String(30), nullable=False)
    correo = Mapped[String] = mapped_column(String(50), nullable=False, unique=True)
    telefono = Mapped[String] = mapped_column(String(15), nullable=False)
    rol = Mapped[Rol]= mapped_column(_enum(Rol))
    estadoUsuario = Mapped[EstadoUsuario] = mapped_column(_enum(EstadoUsuario))
    fechaRegistro = Mapped[datetime] = mapped_column(DateTime(timezone=True), default= ahora_utc)
    contrasenaHash = Mapped[String] = mapped_column(String(255),nullable=False)


    def actualizar_perfil(self, nombres:String, apellidos:String, telefono:String)->None:
        self.nombres = nombres
        self.apellidos = apellidos
        self.telefono = telefono


    def cambiar_estado(self, estadoUs:EstadoUsuario)->None:
        self.estadoUsuario = estadoUs