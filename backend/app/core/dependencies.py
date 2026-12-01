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


def usuario_actual(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Usuario:
    credenciales_invalidas = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Credenciales inválidas o sesión expirada",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decodificar_token_acceso(token)
        id_usuario = int(payload["sub"])
    except (TokenInvalidoError, KeyError, ValueError):
        raise credenciales_invalidas

    usuario = UsuarioRepositorio(db).get_by_id(id_usuario)
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        raise credenciales_invalidas
    return usuario


def requiere_admin(usuario: Usuario = Depends(usuario_actual)) -> Usuario:
    """Deja pasar solo a usuarios con rol ADMINISTRADOR."""
    if not usuario.es_administrador():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol de administrador",
        )
    return usuario
