from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import usuario_actual
from app.models.identidad import Usuario
from app.repositories.identidad import (
    TokenRecuperacionRepositorio,
    UsuarioRepositorio,
)
from app.schemas.identidad import (
    SolicitarRecuperacion,
    TokenAcceso,
    RestablecerContrasena,
    UsuarioActualizarPerfil,
    UsuarioRegistrar,
    UsuarioRespuesta,
    UsuarioIniciarSesion,
)
from app.services.auth_service import AuthService
from app.services.identidad import (
    TokenRecuperacionService,
    UsuarioError,
    UsuarioNoEncontradoError,
    UsuarioService,
)

router = APIRouter(prefix="/auth", tags=["identidad"])
usuarios_router = APIRouter(prefix="/usuarios", tags=["identidad"])


# ---------- Dependencias de servicio ----------

def get_usuario_service(db: Session = Depends(get_db)) -> UsuarioService:
    return UsuarioService(UsuarioRepositorio(db))


def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    return AuthService(UsuarioService(UsuarioRepositorio(db)))


def get_recuperacion_service(db: Session = Depends(get_db)) -> TokenRecuperacionService:
    return TokenRecuperacionService(TokenRecuperacionRepositorio(db))


# ---------- Registro y sesión ----------

@usuarios_router.post("", response_model=UsuarioRespuesta, status_code=status.HTTP_201_CREATED)
def registrar(datos: UsuarioRegistrar, service: UsuarioService = Depends(get_usuario_service)):
    try:
        return service.registrar(datos)
    except UsuarioError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))


@router.post("/login", response_model=TokenAcceso)
def login(datos: UsuarioIniciarSesion, service: AuthService = Depends(get_auth_service)):
    try:
        token = service.iniciar_sesion(datos.correo, datos.contrasena)
    except UsuarioError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))
    return TokenAcceso(access_token=token)


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(usuario: Usuario = Depends(usuario_actual)):
    # Logout del lado del cliente: el cliente descarta el token
    return {"mensaje": "Sesión cerrada"}


# ---------- Perfil del usuario autenticado ----------

@usuarios_router.get("/me", response_model=UsuarioRespuesta)
def obtener_mi_perfil(usuario: Usuario = Depends(usuario_actual)):
    return usuario


@usuarios_router.put("/me/perfil", response_model=UsuarioRespuesta)
def actualizar_mi_perfil(
    datos: UsuarioActualizarPerfil,
    usuario: Usuario = Depends(usuario_actual),
    service: UsuarioService = Depends(get_usuario_service),
):
    try:
        return service.actualizar_perfil(usuario.id_usuario, datos)
    except UsuarioNoEncontradoError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


# ---------- Recuperación de contraseña ----------

@router.post("/recuperar", status_code=status.HTTP_202_ACCEPTED)
def solicitar_recuperacion(
    datos: SolicitarRecuperacion,
    usuario_service: UsuarioService = Depends(get_usuario_service),
    recuperacion: TokenRecuperacionService = Depends(get_recuperacion_service),
):
    usuario = usuario_service.repo.get_by_correo(datos.correo)
    token = None
    # Respuesta idéntica exista o no el correo: evita enumerar usuarios
    if usuario is not None and usuario.estado == "ACTIVO":
        token = recuperacion.generar(usuario, minutos_vigencia=30)
    return {
        "mensaje": "Si el correo está registrado, recibirás un enlace de recuperación",
        "token_desarrollo": token,  # quitar en producción
    }


@router.post("/restablecer", status_code=status.HTTP_200_OK)
def restablecer_contrasena(
    datos: RestablecerContrasena,
    usuario_service: UsuarioService = Depends(get_usuario_service),
    recuperacion: TokenRecuperacionService = Depends(get_recuperacion_service),
):
    if not recuperacion.es_valido(datos.token):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Token inválido o expirado")

    registro = recuperacion.repo.get_by_hash(recuperacion._hash(datos.token))
    usuario = usuario_service.repo.get_by_id(registro.id_usuario)

    from app.core.security import hash_password
    usuario.contrasena_hash = hash_password(datos.nueva_contrasena)
    usuario_service.repo.save(usuario)
    recuperacion.marcar_usado(datos.token)
    return {"mensaje": "Contraseña actualizada"}