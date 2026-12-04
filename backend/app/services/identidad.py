"""Reglas de negocio del dominio Identidad (usuarios, sesión y recuperación).

Mismo estilo que Operación y Pagos: funciones de módulo que reciben ``db``,
lanzan errores de ``app.core.exceptions`` y cierran la transacción con
``confirmar(db)``. Los repositorios solo hacen ``flush()``.

Reglas:
1. El rol nunca se toma del cliente: todo registro nuevo es CLIENTE.
2. Correo y documento únicos (también ante dos registros simultáneos).
3. Mismo mensaje para correo inexistente, contraseña mala o cuenta no activa.
4. Un administrador no cambia su propio estado ni el de otro administrador.
5. Cerrar sesión, cambiar la contraseña o bloquear la cuenta invalidan los
   tokens emitidos antes (``usuarios.token_version``).
6. Recuperación: token aleatorio de un solo uso, solo se guarda su hash, vale
   30 minutos y solo el último. Gastarlo y cambiar la contraseña es UNA
   transacción. No se revela si el correo existe.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import confirmar
from app.core.exceptions import (
    NoAutenticadoError,
    NoEncontradoError,
    PermisoDenegadoError,
    ReglaNegocioError,
    SolicitudInvalidaError,
)
from app.core.security import contrasena_hash, crear_token_acceso, verificar_contrasena
from app.externos.notificaciones import ServicioNotificaciones
from app.core.tiempo import a_utc
from app.models.identidad import EstadoUsuario, Rol, TokenRecuperacion, Usuario
from app.repositories import identidad as repo
from app.schemas.identidad import UsuarioActualizarPerfil, UsuarioRegistrar

MENSAJE_CREDENCIALES = "Credenciales inválidas"
MINUTOS_VIGENCIA_RECUPERACION = 30


# ------------------------------------------------------------------ usuarios
def registrar(db: Session, datos: UsuarioRegistrar) -> Usuario:
    if repo.buscar_usuario_por_correo(db, datos.correo):
        raise ReglaNegocioError("El correo ya está registrado")
    if repo.buscar_usuario_por_documento(db, datos.numero_documento):
        raise ReglaNegocioError("El documento ya está registrado")

    usuario = Usuario(
        tipo_documento=datos.tipo_documento,
        numero_documento=datos.numero_documento,
        nombres=datos.nombres,
        apellidos=datos.apellidos,
        correo=datos.correo.lower(),
        telefono=datos.telefono,
        contrasena_hash=contrasena_hash(datos.contrasena),
        rol=Rol.CLIENTE,  # regla 1
        estado=EstadoUsuario.ACTIVO,
    )
    try:
        repo.guardar(db, usuario)
        confirmar(db)
    except IntegrityError as error:
        # Dos registros iguales al mismo tiempo: ambos pasan las validaciones
        # de arriba, pero la base (índices únicos) solo deja guardar uno.
        raise ReglaNegocioError("El correo o el documento ya está registrado") from error
    return usuario


def obtener_usuario(db: Session, id_usuario: int) -> Usuario:
    usuario = repo.obtener_usuario(db, id_usuario)
    if usuario is None:
        raise NoEncontradoError("Usuario no encontrado")
    return usuario


def obtener_correo(db: Session, id_usuario: int) -> str | None:
    """API interna para otros dominios: Ventas manda los tiquetes a este correo.

    Devuelve solo el correo (no el modelo ``Usuario``), así Ventas no depende
    de las tablas de Identidad.
    """
    usuario = repo.obtener_usuario(db, id_usuario)
    return usuario.correo if usuario is not None else None


def listar_usuarios(db: Session) -> list[Usuario]:
    return repo.listar_usuarios(db)


def actualizar_perfil(db: Session, id_usuario: int, datos: UsuarioActualizarPerfil) -> Usuario:
    usuario = obtener_usuario(db, id_usuario)
    # Solo estos campos se pueden cambiar desde el perfil
    usuario.nombres = datos.nombres
    usuario.apellidos = datos.apellidos
    usuario.telefono = datos.telefono
    confirmar(db)
    return usuario


def cambiar_estado(db: Session, id_usuario: int, estado: EstadoUsuario, id_admin: int) -> Usuario:
    if id_usuario == id_admin:
        # Evita que el único administrador se bloquee a sí mismo
        raise ReglaNegocioError("No puedes cambiar el estado de tu propia cuenta")
    usuario = obtener_usuario(db, id_usuario)
    if usuario.es_administrador():
        # Un administrador no puede bloquear a otro. Si de verdad hay que
        # hacerlo, se hace a mano en la base de datos.
        raise PermisoDenegadoError("No se puede cambiar el estado de otro administrador")
    usuario.estado = estado
    if estado != EstadoUsuario.ACTIVO:
        usuario.revocar_sesiones()
    confirmar(db)
    return usuario


# -------------------------------------------------------------------- sesión
def iniciar_sesion(db: Session, correo: str, contrasena: str) -> str:
    """Devuelve el JWT. Regla 3: un solo mensaje para cualquier fallo."""
    usuario = repo.buscar_usuario_por_correo(db, correo)
    if (
        usuario is None
        or not verificar_contrasena(contrasena, usuario.contrasena_hash)
        or usuario.estado != EstadoUsuario.ACTIVO
    ):
        raise NoAutenticadoError(MENSAJE_CREDENCIALES)
    return crear_token_acceso(usuario.id_usuario, usuario.rol.value, usuario.token_version)


def cerrar_sesion(db: Session, id_usuario: int) -> None:
    """Invalida TODOS los tokens del usuario (en todos sus dispositivos)."""
    obtener_usuario(db, id_usuario).revocar_sesiones()
    confirmar(db)


# ------------------------------------------------- recuperar la contraseña
def solicitar_recuperacion(db: Session, notificaciones: ServicioNotificaciones, correo: str) -> None:
    usuario = repo.buscar_usuario_por_correo(db, correo)
    # No se avisa si el correo existe o no: evita enumerar usuarios
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        return
    token = _generar_token_recuperacion(db, usuario.id_usuario)
    destinatario = usuario.correo
    # Primero se confirma y DESPUÉS se envía el correo: el envío (lento,
    # externo) no deja abierta la transacción, y nunca sale un enlace con un
    # token que no quedó guardado.
    confirmar(db)
    # TODO: cuando exista el frontend, usar la URL real de la pantalla de restablecer
    notificaciones.enviar_recuperacion(destinatario, f"/restablecer?token={token}")


def restablecer_contrasena(db: Session, token: str, nueva_contrasena: str) -> None:
    """Gastar el token y cambiar la contraseña es UNA sola transacción: si el
    cambio falla, el token no queda quemado y se puede volver a usar."""
    try:
        id_usuario = consumir_token_recuperacion(db, token)
        _aplicar_contrasena(db, id_usuario, nueva_contrasena)
    except Exception:
        db.rollback()
        raise
    confirmar(db)


def consumir_token_recuperacion(db: Session, token_plano: str) -> int:
    """Valida el token, lo marca como usado (sin confirmar) y devuelve el id del usuario.

    Se marca con un solo UPDATE condicional ("si todavía no está usado"): si
    llegan dos peticiones con el mismo token, la base solo deja que UNA lo cambie.
    """
    registro = repo.marcar_token_usado(db, hash_token(token_plano))
    if registro is None or a_utc(registro.fecha_expiracion) <= datetime.now(timezone.utc):
        raise SolicitudInvalidaError("Token inválido o expirado")
    return registro.id_usuario


def hash_token(token: str) -> str:
    # SHA-256 basta: el token ya es aleatorio y largo (no es una contraseña)
    return hashlib.sha256(token.encode()).hexdigest()


def _generar_token_recuperacion(db: Session, id_usuario: int) -> str:
    repo.invalidar_tokens_pendientes(db, id_usuario)
    token_plano = secrets.token_urlsafe(32)  # solo se envía por correo, nunca se guarda
    repo.guardar(
        db,
        TokenRecuperacion(
            id_usuario=id_usuario,
            token_hash=hash_token(token_plano),
            fecha_expiracion=datetime.now(timezone.utc) + timedelta(minutes=MINUTOS_VIGENCIA_RECUPERACION),
        ),
    )
    return token_plano


def _aplicar_contrasena(db: Session, id_usuario: int, nueva_contrasena: str) -> None:
    usuario = repo.obtener_usuario(db, id_usuario)
    if usuario is None:
        raise SolicitudInvalidaError("Token inválido o expirado")
    usuario.contrasena_hash = contrasena_hash(nueva_contrasena)
    usuario.revocar_sesiones()  # un token robado antes del cambio ya no sirve
    db.flush()
