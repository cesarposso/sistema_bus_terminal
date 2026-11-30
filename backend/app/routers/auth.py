from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories.identidad import UsuarioRepositorio
from app.schemas.identidad import TokenAcceso
from app.services.auth_service import AuthService
from app.services.identidad import UsuarioError, UsuarioService

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenAcceso)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    service = AuthService(UsuarioService(UsuarioRepositorio(db)))
    try:
        token = service.iniciar_sesion(form.username, form.password)
    except UsuarioError as e:
        raise HTTPException(status_code=401, detail=str(e))
    return TokenAcceso(access_token=token)