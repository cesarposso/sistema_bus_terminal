"""Modelos SQLAlchemy del dominio Identidad (usuarios y recuperación de contraseña).

Las columnas usan snake_case, igual que el resto de tablas del proyecto
(``id_ciudad``, ``id_pago``...). El JSON sale en camelCase gracias a ``BaseSchema``.
"""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.enums import EstadoUsuario, Rol, TipoDocumento
from app.core.tiempo import ahora_utc
from app.models.restricciones import columna_enum as _enum, valor_de_enum

# Se re-exportan para no romper imports como ``from app.models.identidad import Rol``.
__all__ = ["EstadoUsuario", "Rol", "TokenRecuperacion", "Usuario"]


class Usuario(Base):
    __tablename__ = "usuarios"
    __table_args__ = (
        valor_de_enum("usuarios", "tipo_documento", TipoDocumento),
        valor_de_enum("usuarios", "rol", Rol),
        valor_de_enum("usuarios", "estado", EstadoUsuario),
    )

    id_usuario: Mapped[int] = mapped_column(Integer, primary_key=True)
    tipo_documento: Mapped[TipoDocumento] = mapped_column(_enum(TipoDocumento), nullable=False)
    numero_documento: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)
    # Mismo tamaño que en conductores (80/80/20). 254 es el máximo de un correo (RFC 5321).
    nombres: Mapped[str] = mapped_column(String(80), nullable=False)
    apellidos: Mapped[str] = mapped_column(String(80), nullable=False)
    correo: Mapped[str] = mapped_column(String(254), nullable=False, unique=True)
    telefono: Mapped[str] = mapped_column(String(20), nullable=False)
    rol: Mapped[Rol] = mapped_column(_enum(Rol), nullable=False, default=Rol.CLIENTE)
    estado: Mapped[EstadoUsuario] = mapped_column(
        _enum(EstadoUsuario), nullable=False, default=EstadoUsuario.ACTIVO
    )
    fecha_registro: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=ahora_utc
    )
    contrasena_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # Va dentro de cada JWT ("ver"). Al cerrar sesión o cambiar la contraseña se
    # suma 1 y todos los tokens emitidos antes dejan de servir (ver dependencies.py).
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    tokens_recuperacion: Mapped[list["TokenRecuperacion"]] = relationship(back_populates="usuario")

    def es_administrador(self) -> bool:
        return self.rol == Rol.ADMINISTRADOR

    def revocar_sesiones(self) -> None:
        """Invalida todos los JWT de este usuario (en todos sus dispositivos).

        El +1 se hace EN LA BASE (``token_version = token_version + 1``), no en
        Python: si llegan a la vez un logout y un cambio de contraseña, los dos
        suman y ninguno pisa al otro.
        """
        self.token_version = Usuario.token_version + 1


# "Ana@x.com" y "ana@x.com" son el mismo correo: la base no deja registrar los dos
# aunque alguien se salte el servicio (que ya guarda el correo en minúsculas).
Index("uq_usuarios_correo_lower", func.lower(Usuario.correo), unique=True)


class TokenRecuperacion(Base):
    """Token de un solo uso para restablecer la contraseña. Solo se guarda su hash."""

    __tablename__ = "tokens_recuperacion"

    id_token: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_usuario: Mapped[int] = mapped_column(ForeignKey("usuarios.id_usuario"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    fecha_expiracion: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    usado: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    usuario: Mapped[Usuario] = relationship(back_populates="tokens_recuperacion")
