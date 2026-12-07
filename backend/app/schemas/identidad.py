import re

from pydantic import EmailStr, Field, field_validator

from app.enums import EstadoUsuario, Rol, TipoDocumento
from app.schemas.base import (
    BaseSchema,
    FechaHoraUtc,
    _validar_documento_alfanumerico,
    _validar_nombre,
    _validar_telefono,
)


def _validar_contrasena(v: str) -> str:
    """Regla única de contraseña: se usa al registrarse y al restablecerla."""
    if not v.strip():
        raise ValueError("La contraseña no puede estar formada solo por espacios")
    if not re.search(r"[A-Za-z]", v) or not re.search(r"[0-9]", v):
        raise ValueError("La contraseña debe contener al menos una letra y un número")
    return v


class UsuarioRegistrar(BaseSchema):
    tipo_documento: TipoDocumento
    numero_documento: str = Field(min_length=5, max_length=30)
    nombres: str = Field(min_length=2, max_length=80)
    apellidos: str = Field(min_length=2, max_length=80)
    correo: EmailStr = Field(max_length=254)
    telefono: str = Field(min_length=7, max_length=20)
    contrasena: str = Field(min_length=8, max_length=128)

    _documento = field_validator("numero_documento")(_validar_documento_alfanumerico)

    @field_validator("correo")
    @classmethod
    def correo_minusculas(cls, v: str) -> str:
        # Evita que "Ana@x.com" y "ana@x.com" sean dos cuentas distintas
        return v.lower()

    _nombres = field_validator("nombres", "apellidos")(_validar_nombre)
    _telefono = field_validator("telefono")(_validar_telefono)
    _contrasena = field_validator("contrasena")(_validar_contrasena)


class UsuarioIniciarSesion(BaseSchema):
    correo: EmailStr
    contrasena: str = Field(min_length=1, max_length=128)


class UsuarioActualizarPerfil(BaseSchema):
    nombres: str = Field(min_length=2, max_length=80)
    apellidos: str = Field(min_length=2, max_length=80)
    telefono: str = Field(min_length=7, max_length=20)

    _nombres = field_validator("nombres", "apellidos")(_validar_nombre)
    _telefono = field_validator("telefono")(_validar_telefono)


class UsuarioCambiarEstado(BaseSchema):
    estado: EstadoUsuario


class UsuarioRespuesta(BaseSchema):
    id_usuario: int
    tipo_documento: TipoDocumento
    numero_documento: str
    nombres: str
    apellidos: str
    correo: str
    telefono: str
    rol: Rol
    estado: EstadoUsuario
    fecha_registro: FechaHoraUtc


class TokenAcceso(BaseSchema):
    access_token: str
    token_type: str = "bearer"


class SolicitarRecuperacion(BaseSchema):
    correo: EmailStr


class RestablecerContrasena(BaseSchema):
    token: str = Field(min_length=20, max_length=256)
    nueva_contrasena: str = Field(min_length=8, max_length=128)

    _contrasena = field_validator("nueva_contrasena")(_validar_contrasena)


class Mensaje(BaseSchema):
    mensaje: str
