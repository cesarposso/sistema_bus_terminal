"""Dependencias de autenticación y autorización para los routers."""

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import TokenInvalidoError, decodificar_token_acceso
from app.models.identidad import EstadoUsuario, Usuario
from app.repositories.identidad import UsuarioRepositorio

# tokenUrl es la ruta que usa el botón "Authorize" de /docs (formulario, no JSON).
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.api_v1_prefix}/auth/token")
# Igual, pero sin token NO responde 401: sirve para endpoints públicos que
# muestran más datos cuando quien consulta es un administrador.
oauth2_opcional = OAuth2PasswordBearer(tokenUrl=f"{settings.api_v1_prefix}/auth/token", auto_error=False)


def _usuario_del_token(token: str, db: Session) -> Usuario | None:
    try:
        payload = decodificar_token_acceso(token)
        id_usuario = int(payload["sub"])
        version = int(payload["ver"])
    except (TokenInvalidoError, KeyError, ValueError, TypeError):
        return None
    usuario = UsuarioRepositorio(db).get_by_id(id_usuario)
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        return None
    if version != usuario.token_version:
        # Token emitido antes de un logout o de un cambio de contraseña.
        return None
    return usuario


def usuario_actual(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Usuario:
    usuario = _usuario_del_token(token, db)
    if usuario is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales inválidas o sesión expirada",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return usuario


def usuario_opcional(
    token: str | None = Depends(oauth2_opcional),
    db: Session = Depends(get_db),
) -> Usuario | None:
    """Usuario con sesión, o ``None`` si es un visitante (o el token no sirve)."""
    if not token:
        return None
    return _usuario_del_token(token, db)


def es_admin(usuario: Usuario | None) -> bool:
    return usuario is not None and usuario.es_administrador()


def requiere_admin(usuario: Usuario = Depends(usuario_actual)) -> Usuario:
    """Deja pasar solo a usuarios con rol ADMINISTRADOR."""
    if not usuario.es_administrador():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol de administrador",
        )
    return usuario
