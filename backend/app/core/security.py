"""Hash de contraseñas (Argon2) y tokens de acceso (JWT).

Se usan ``argon2-cffi`` y ``PyJWT`` directamente: ``passlib`` y ``python-jose``
ya casi no se mantienen y fallan con versiones nuevas de Python.
"""

import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings
from app.enums import Rol

# Se re-exporta para que quien decodifique tokens capture un solo tipo de error.
TokenInvalidoError = jwt.InvalidTokenError

_hasher = PasswordHasher()
# Cada hash de Argon2 usa ~64 MB de RAM a propósito. Sin tope, una ráfaga de 40
# logins a la vez pide ~2,5 GB y puede tumbar el servidor. Con el semáforo,
# como máximo 4 se calculan al mismo tiempo y los demás esperan su turno.
_argon2_en_paralelo = threading.BoundedSemaphore(4)
# Hash de una contraseña que nadie conoce. Se verifica cuando el correo NO
# existe para que la respuesta tarde lo mismo que con un correo real (si no,
# por el tiempo de respuesta se sabría qué correos están registrados).
_HASH_FICTICIO = _hasher.hash("contrasena-ficticia-para-igualar-tiempos")


@dataclass(frozen=True)
class UsuarioAutenticado:
    """Quién hace la petición. Es lo ÚNICO que los demás dominios saben del usuario.

    Operación, Pagos y Ventas reciben esto (no el modelo ORM ``Usuario`` de
    Identidad): así no dependen de las tablas de otro dominio.
    """

    id_usuario: int
    rol: Rol

    def es_administrador(self) -> bool:
        return self.rol == Rol.ADMINISTRADOR


def contrasena_hash(contrasena: str) -> str:
    with _argon2_en_paralelo:
        return _hasher.hash(contrasena)


def verificar_contrasena(contrasena_normal: str, contrasena_hash: str) -> bool:
    try:
        with _argon2_en_paralelo:
            return _hasher.verify(contrasena_hash, contrasena_normal)
    except (VerificationError, InvalidHashError):
        return False


def gastar_tiempo_como_verificacion(contrasena_normal: str) -> None:
    """Hace el mismo trabajo que ``verificar_contrasena`` y descarta el resultado."""
    verificar_contrasena(contrasena_normal, _HASH_FICTICIO)


def _clave_secreta() -> str:
    if not settings.secret_key:
        raise RuntimeError(
            "Falta SECRET_KEY en backend/.env. Genera una con: "
            'python -c "import secrets; print(secrets.token_urlsafe(32))"'
        )
    return settings.secret_key


def crear_token_acceso(id_usuario: int, rol: str, version: int = 0) -> str:
    ahora = datetime.now(timezone.utc)
    payload = {
        "sub": str(id_usuario),
        "rol": rol,
        "ver": version,  # debe coincidir con usuarios.token_version (revocación)
        "jti": str(uuid.uuid4()),
        "iat": ahora,
        "exp": ahora + timedelta(minutes=settings.minutos_token_acceso),
    }
    return jwt.encode(payload, _clave_secreta(), algorithm=settings.algoritmo_jwt)


def decodificar_token_acceso(token: str) -> dict:
    """Lanza ``TokenInvalidoError`` si la firma es inválida o el token expiró."""
    return jwt.decode(
        token,
        _clave_secreta(),
        algorithms=[settings.algoritmo_jwt],
        # Un token sin vencimiento, sin usuario o sin versión se rechaza aunque la firma sea buena.
        options={"require": ["exp", "sub", "ver"]},
    )
