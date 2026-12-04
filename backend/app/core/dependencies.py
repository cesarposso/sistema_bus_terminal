"""Dependencias de autenticación y autorización para los routers.

Devuelven ``UsuarioAutenticado`` (id y rol), nunca el modelo ORM ``Usuario``.
El dominio que necesite más datos del usuario los pide a Identidad por su id.
"""

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import NoAutenticadoError, PermisoDenegadoError
from app.core.security import TokenInvalidoError, UsuarioAutenticado, decodificar_token_acceso
from app.enums import EstadoUsuario
from app.repositories import identidad as repo_identidad

__all__ = ["UsuarioAutenticado", "es_admin", "requiere_admin", "usuario_actual", "usuario_opcional"]

# tokenUrl es la ruta que usa el botón "Authorize" de /docs (formulario, no JSON).
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.api_v1_prefix}/auth/token", auto_error=False)
# Igual, pero sin token NO responde 401: sirve para endpoints públicos que
# muestran más datos cuando quien consulta es un administrador.
oauth2_opcional = OAuth2PasswordBearer(tokenUrl=f"{settings.api_v1_prefix}/auth/token", auto_error=False)


def _usuario_del_token(token: str | None, db: Session) -> UsuarioAutenticado | None:
    if not token:
        return None
    try:
        payload = decodificar_token_acceso(token)
        id_usuario = int(payload["sub"])
        version = int(payload["ver"])
    except (TokenInvalidoError, KeyError, ValueError, TypeError):
        return None
    usuario = repo_identidad.obtener_usuario(db, id_usuario)
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        return None
    if version != usuario.token_version:
        # Token emitido antes de un logout o de un cambio de contraseña.
        return None
    return UsuarioAutenticado(id_usuario=usuario.id_usuario, rol=usuario.rol)


def usuario_actual(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> UsuarioAutenticado:
    usuario = _usuario_del_token(token, db)
    if usuario is None:
        raise NoAutenticadoError("Credenciales inválidas o sesión expirada")
    return usuario


def usuario_opcional(
    token: str | None = Depends(oauth2_opcional),
    db: Session = Depends(get_db),
) -> UsuarioAutenticado | None:
    """Usuario con sesión, o ``None`` si es un visitante (o el token no sirve)."""
    return _usuario_del_token(token, db)


def es_admin(usuario: UsuarioAutenticado | None) -> bool:
    return usuario is not None and usuario.es_administrador()


def requiere_admin(usuario: UsuarioAutenticado = Depends(usuario_actual)) -> UsuarioAutenticado:
    """Deja pasar solo a usuarios con rol ADMINISTRADOR."""
    if not usuario.es_administrador():
        raise PermisoDenegadoError("Se requiere rol de administrador")
    return usuario
