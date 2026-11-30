import enum
from datetime import datetime, timezone
from app.enums.comunes import TipoDocumento

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Boolean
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


def _enum(tipo: type[enum.Enum]) -> Enum:
    return Enum(tipo, native_enum=False, length=20, validate_strings=True)

class Usuario(Base):
    __tablename__ = "usuarios"

    id_usuario: Mapped[int] = mapped_column("idUsuario", Integer, primary_key=True)
    tipo_documento: Mapped[TipoDocumento] = mapped_column("tipoDocumento", _enum(TipoDocumento), nullable=False)
    numero_documento: Mapped[str] = mapped_column("numeroDocumento", String(30), nullable=False, unique=True)
    nombres: Mapped[str] = mapped_column(String(30), nullable=False)
    apellidos: Mapped[str] = mapped_column(String(30), nullable=False)
    correo: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    telefono: Mapped[str] = mapped_column(String(15), nullable=False)
    rol: Mapped[Rol] = mapped_column(_enum(Rol), nullable=False, default=Rol.CLIENTE)
    estado: Mapped[EstadoUsuario] = mapped_column("estadoUsuario", _enum(EstadoUsuario), nullable=False, default=EstadoUsuario.ACTIVO)
    fecha_registro: Mapped[datetime] = mapped_column("fechaRegistro", DateTime(timezone=True), default=ahora_utc)
    contrasena_hash: Mapped[str] = mapped_column("contrasenaHash", String(255), nullable=False)

    tokens_recuperacion = relationship("TokenRecuperacion", back_populates="usuario")

    def es_administrador(self) -> bool:
        return self.rol == Rol.ADMINISTRADOR


class TokenRecuperacion(Base):
    __tablename__ = "tokens_recuperacion"

    id_token: Mapped[int] = mapped_column("idToken", Integer, primary_key=True)
    id_usuario: Mapped[int] = mapped_column("idUsuario", ForeignKey("usuarios.idUsuario"), index=True)
    token_hash: Mapped[str] = mapped_column("tokenHash", String(128), unique=True)
    fecha_expiracion: Mapped[datetime] = mapped_column("fechaExpiracion", DateTime(timezone=True))
    usado: Mapped[bool] = mapped_column(Boolean, default=False)

    usuario = relationship("Usuario", back_populates="tokens_recuperacion")