"""Endpoints del dominio Identidad.

- ``/auth``: inicio y cierre de sesión, recuperación de contraseña.
- ``/usuarios``: registro, perfil propio y administración de usuarios.

Igual que Operación y Pagos: el router solo traduce HTTP <-> servicio. Los
errores de dominio los convierte en HTTP el manejador único de ``main.py``.
"""

from fastapi import APIRouter, BackgroundTasks, Depends, Form, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import UsuarioAutenticado, requiere_admin, usuario_actual
from app.core.exceptions import NoAutenticadoError
from app.core.limitador import error_429, ip_cliente, limitador, limitar_por_ip
from app.externos.notificaciones import ServicioNotificaciones, get_notificaciones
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
from app.services import identidad as servicio

router = APIRouter(prefix="/auth", tags=["identidad"])
usuarios_router = APIRouter(prefix="/usuarios", tags=["identidad"])


# ---------- Límites de intentos (contra fuerza bruta) ----------
# Por IP: frenan a quien prueba muchas contraseñas o crea cuentas en masa.
LIMITE_LOGIN = limitar_por_ip("login", maximo=10, ventana_seg=60)
LIMITE_REGISTRO = limitar_por_ip("registro", maximo=10, ventana_seg=3600)
LIMITE_RECUPERAR = limitar_por_ip("recuperar", maximo=5, ventana_seg=900)
LIMITE_RESTABLECER = limitar_por_ip("restablecer", maximo=10, ventana_seg=900)
# Por IP + correo: tras 5 contraseñas malas desde una IP, esa IP no puede seguir
# probando ese correo por 15 minutos. Antes la clave era solo el correo, y
# cualquiera podía dejar sin entrar a otra persona (o al admin) fallando 5 veces
# a propósito; ahora solo se bloquea quien falla, no el dueño de la cuenta.
FALLOS_POR_CORREO = 5
VENTANA_FALLOS_SEG = 900


def _clave_fallos(request: Request, correo: str) -> str:
    return f"login-fallido:{ip_cliente(request)}:{correo.strip().lower()}"


def _iniciar_sesion(request: Request, db: Session, correo: str, contrasena: str) -> str:
    clave = _clave_fallos(request, correo)
    if settings.limitar_intentos and limitador.excedido(clave, FALLOS_POR_CORREO, VENTANA_FALLOS_SEG):
        raise error_429(VENTANA_FALLOS_SEG)
    try:
        token = servicio.iniciar_sesion(db, correo, contrasena)
    except NoAutenticadoError:
        if settings.limitar_intentos:
            limitador.registrar(clave, FALLOS_POR_CORREO, VENTANA_FALLOS_SEG)  # cuenta el fallo
        raise
    limitador.olvidar(clave)
    return token


# ---------- Sesión ----------

@router.post("/login", response_model=TokenAcceso, dependencies=[LIMITE_LOGIN])
def login(request: Request, datos: UsuarioIniciarSesion, db: Session = Depends(get_db)):
    """Login del frontend (JSON). Responde ``{"accessToken": ..., "tokenType": "bearer"}``."""
    return TokenAcceso(access_token=_iniciar_sesion(request, db, datos.correo, datos.contrasena))


def login_formulario(
    request: Request,
    username: str = Form(max_length=254),
    password: str = Form(max_length=128),
    db: Session = Depends(get_db),
):
    """Login con formulario para el botón "Authorize" de /docs (el campo username es el correo).

    Solo existe en desarrollo (en producción no hay /docs). Tiene los mismos
    límites de tamaño que el login JSON: así nadie manda megas a Argon2.
    Devuelve las llaves en snake_case porque así lo exige el estándar OAuth2.
    """
    return {"access_token": _iniciar_sesion(request, db, username, password), "token_type": "bearer"}


if settings.es_desarrollo:
    router.add_api_route(
        "/token", login_formulario, methods=["POST"], include_in_schema=False, dependencies=[LIMITE_LOGIN]
    )


@router.post("/logout", response_model=Mensaje)
def logout(usuario: UsuarioAutenticado = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Cierra la sesión de verdad: el token deja de servir en el acto.

    Se cierran TODAS las sesiones del usuario (todos sus dispositivos), porque
    el JWT no se guarda en la base; lo que cambia es ``usuarios.token_version``.
    """
    servicio.cerrar_sesion(db, usuario.id_usuario)
    return Mensaje(mensaje="Sesión cerrada")


# ---------- Recuperación de contraseña ----------

@router.post(
    "/recuperar",
    response_model=Mensaje,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[LIMITE_RECUPERAR],
)
def solicitar_recuperacion(
    datos: SolicitarRecuperacion,
    tareas: BackgroundTasks,
    db: Session = Depends(get_db),
    notificaciones: ServicioNotificaciones = Depends(get_notificaciones),
):
    envio = servicio.solicitar_recuperacion(db, datos.correo)
    if envio is not None:
        # El correo sale DESPUÉS de responder: la respuesta tarda lo mismo
        # exista o no el correo (no se puede enumerar usuarios por el tiempo).
        tareas.add_task(notificaciones.enviar_recuperacion, *envio)
    # Respuesta idéntica exista o no el correo: evita enumerar usuarios
    return Mensaje(mensaje="Si el correo está registrado, recibirás un enlace de recuperación")


@router.post("/restablecer", response_model=Mensaje, dependencies=[LIMITE_RESTABLECER])
def restablecer_contrasena(datos: RestablecerContrasena, db: Session = Depends(get_db)):
    correo = servicio.restablecer_contrasena(db, datos.token, datos.nueva_contrasena)
    # Con la contraseña nueva, los fallos viejos de ese correo ya no cuentan.
    limitador.olvidar_con_sufijo(f":{correo}")
    return Mensaje(mensaje="Contraseña actualizada")


# ---------- Registro y perfil propio ----------

@usuarios_router.post(
    "",
    response_model=UsuarioRespuesta,
    status_code=status.HTTP_201_CREATED,
    dependencies=[LIMITE_REGISTRO],
)
def registrar(datos: UsuarioRegistrar, db: Session = Depends(get_db)):
    return servicio.registrar(db, datos)


@usuarios_router.get("/me", response_model=UsuarioRespuesta)
def obtener_mi_perfil(usuario: UsuarioAutenticado = Depends(usuario_actual), db: Session = Depends(get_db)):
    return servicio.obtener_usuario(db, usuario.id_usuario)


@usuarios_router.put("/me/perfil", response_model=UsuarioRespuesta)
def actualizar_mi_perfil(
    datos: UsuarioActualizarPerfil,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    return servicio.actualizar_perfil(db, usuario.id_usuario, datos)


# ---------- Administración (solo ADMINISTRADOR) ----------

@usuarios_router.get("", response_model=list[UsuarioRespuesta], dependencies=[Depends(requiere_admin)])
def listar_usuarios(
    limite: int = Query(100, ge=1, le=100),
    desde: int = Query(0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
):
    """Usuarios de a ``limite`` (máximo 100). Para la página siguiente: ``desde=100``."""
    return servicio.listar_usuarios(db, limite, desde)


@usuarios_router.patch("/{id_usuario}/estado", response_model=UsuarioRespuesta)
def cambiar_estado_usuario(
    id_usuario: int,
    datos: UsuarioCambiarEstado,
    admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
):
    return servicio.cambiar_estado(db, id_usuario, datos.estado, admin.id_usuario)
