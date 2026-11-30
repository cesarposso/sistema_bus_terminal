from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decodificar_token_acceso
from app.models.identidad import EstadoUsuario, Usuario
from app.repositories.identidad import UsuarioRepositorio

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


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
    except (JWTError, KeyError, ValueError):
        raise credenciales_invalidas

    usuario = UsuarioRepositorio(db).get_by_id(id_usuario)
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        raise credenciales_invalidas
    return usuario