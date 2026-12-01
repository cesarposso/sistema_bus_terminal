"""Endpoints del dominio Identidad.

- ``/auth``: inicio y cierre de sesión, recuperación de contraseña.
- ``/usuarios``: registro, perfil propio y administración de usuarios.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import requiere_admin, usuario_actual
from app.externos.notificaciones import ServicioNotificaciones, get_notificaciones
from app.models.identidad import Usuario
from app.repositories.identidad import TokenRecuperacionRepositorio, UsuarioRepositorio
from app.schemas.identidad import (
    Mensaje,
    RestablecerContrasena,
    SolicitarRecuperacion,
    TokenAcceso,
    UsuarioActualizarPerfil,
    UsuarioCambiarEstado,
    UsuarioIniciarSesion,
    UsuarioRegistrar,
    UsuarioRespuesta,
)
from app.services.auth_service import AuthService
from app.services.identidad import (
    CredencialesInvalidasError,
    RecuperacionService,
    TokenRecuperacionInvalidoError,
    TokenRecuperacionService,
    UsuarioDuplicadoError,
    UsuarioError,
    UsuarioInactivoError,
    UsuarioNoEncontradoError,
    UsuarioService,
)

router = APIRouter(prefix="/auth", tags=["identidad"])
usuarios_router = APIRouter(prefix="/usuarios", tags=["identidad"])


# ---------- Dependencias de servicio ----------

def get_usuario_service(db: Session = Depends(get_db)) -> UsuarioService:
    return UsuarioService(UsuarioRepositorio(db))


def get_auth_service(service: UsuarioService = Depends(get_usuario_service)) -> AuthService:
    return AuthService(service)


def get_recuperacion_service(
    db: Session = Depends(get_db),
    notificaciones: ServicioNotificaciones = Depends(get_notificaciones),
) -> RecuperacionService:
    return RecuperacionService(
        UsuarioService(UsuarioRepositorio(db)),
        TokenRecuperacionService(TokenRecuperacionRepositorio(db)),
        notificaciones,
    )


def _iniciar_sesion(service: AuthService, correo: str, contrasena: str) -> str:
    try:
        return service.iniciar_sesion(correo, contrasena)
    except (CredencialesInvalidasError, UsuarioInactivoError) as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e),
            headers={"WWW-Authenticate": "Bearer"},
        )


# ---------- Sesión ----------

@router.post("/login", response_model=TokenAcceso)
def login(datos: UsuarioIniciarSesion, service: AuthService = Depends(get_auth_service)):
    """Login del frontend (JSON). Responde ``{"accessToken": ..., "tokenType": "bearer"}``."""
    return TokenAcceso(access_token=_iniciar_sesion(service, datos.correo, datos.contrasena))


@router.post("/token", include_in_schema=False)
def login_formulario(
    form: OAuth2PasswordRequestForm = Depends(),
    service: AuthService = Depends(get_auth_service),
):
    """Login con formulario para el botón "Authorize" de /docs (el campo username es el correo).

    Devuelve las llaves en snake_case porque así lo exige el estándar OAuth2.
    """
    token = _iniciar_sesion(service, form.username, form.password)
    return {"access_token": token, "token_type": "bearer"}


@router.post("/logout", response_model=Mensaje)
def logout(usuario: Usuario = Depends(usuario_actual)):
    # JWT sin estado: el cliente descarta el token y este expira solo.
    return Mensaje(mensaje="Sesión cerrada")


# ---------- Recuperación de contraseña ----------

@router.post("/recuperar", response_model=Mensaje, status_code=status.HTTP_202_ACCEPTED)
def solicitar_recuperacion(
    datos: SolicitarRecuperacion,
    service: RecuperacionService = Depends(get_recuperacion_service),
):
    service.solicitar(datos.correo)
    # Respuesta idéntica exista o no el correo: evita enumerar usuarios
    return Mensaje(mensaje="Si el correo está registrado, recibirás un enlace de recuperación")


@router.post("/restablecer", response_model=Mensaje)
def restablecer_contrasena(
    datos: RestablecerContrasena,
    service: RecuperacionService = Depends(get_recuperacion_service),
):
    try:
        service.restablecer(datos.token, datos.nueva_contrasena)
    except (TokenRecuperacionInvalidoError, UsuarioNoEncontradoError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token inválido o expirado")
    return Mensaje(mensaje="Contraseña actualizada")


# ---------- Registro y perfil propio ----------

@usuarios_router.post("", response_model=UsuarioRespuesta, status_code=status.HTTP_201_CREATED)
def registrar(datos: UsuarioRegistrar, service: UsuarioService = Depends(get_usuario_service)):
    try:
        return service.registrar(datos)
    except UsuarioDuplicadoError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))


@usuarios_router.get("/me", response_model=UsuarioRespuesta)
def obtener_mi_perfil(usuario: Usuario = Depends(usuario_actual)):
    return usuario


@usuarios_router.put("/me/perfil", response_model=UsuarioRespuesta)
def actualizar_mi_perfil(
    datos: UsuarioActualizarPerfil,
    usuario: Usuario = Depends(usuario_actual),
    service: UsuarioService = Depends(get_usuario_service),
):
    return service.actualizar_perfil(usuario.id_usuario, datos)


# ---------- Administración (solo ADMINISTRADOR) ----------

@usuarios_router.get("", response_model=list[UsuarioRespuesta])
def listar_usuarios(
    _admin: Usuario = Depends(requiere_admin),
    service: UsuarioService = Depends(get_usuario_service),
):
    return service.listar()


@usuarios_router.patch("/{id_usuario}/estado", response_model=UsuarioRespuesta)
def cambiar_estado_usuario(
    id_usuario: int,
    datos: UsuarioCambiarEstado,
    admin: Usuario = Depends(requiere_admin),
    service: UsuarioService = Depends(get_usuario_service),
):
    try:
        return service.cambiar_estado(id_usuario, datos.estado, admin.id_usuario)
    except UsuarioNoEncontradoError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except UsuarioError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
