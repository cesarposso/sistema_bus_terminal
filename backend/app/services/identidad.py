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
from app.core.config import settings
from app.core.security import (
    contrasena_hash,
    crear_token_acceso,
    gastar_tiempo_como_verificacion,
    verificar_contrasena,
)
from app.core.tiempo import a_utc
from app.models.identidad import EstadoUsuario, Rol, TokenRecuperacion, Usuario
from app.repositories import identidad as repo
from app.schemas.identidad import UsuarioActualizarPerfil, UsuarioRegistrar

MENSAJE_CREDENCIALES = "Credenciales inválidas"
MINUTOS_VIGENCIA_RECUPERACION = 30
# Un correo solo puede pedir un enlace nuevo cada 5 minutos. Si no, cualquiera
# podría llenarle el buzón a otro, o anular su enlace bueno pidiendo otro.
MINUTOS_ENTRE_RECUPERACIONES = 5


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


def obtener_contacto(db: Session, id_usuario: int) -> tuple[str, str] | None:
    """Igual que ``obtener_correo``, pero incluye el nombre completo para personalizar correos."""
    usuario = repo.obtener_usuario(db, id_usuario)
    if usuario is None:
        return None
    nombre = f"{usuario.nombres} {usuario.apellidos}".strip()
    return usuario.correo, nombre


def listar_usuarios(db: Session, limite: int = 100, desde: int = 0) -> list[Usuario]:
    return repo.listar_usuarios(db, limite, desde)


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
        # Un enlace de recuperación pedido antes del bloqueo ya no sirve.
        repo.invalidar_tokens_pendientes(db, usuario.id_usuario)
    confirmar(db)
    return usuario


# -------------------------------------------------------------------- sesión
def iniciar_sesion(db: Session, correo: str, contrasena: str) -> str:
    """Devuelve el JWT. Regla 3: un solo mensaje para cualquier fallo."""
    usuario = repo.buscar_usuario_por_correo(db, correo)
    if usuario is None:
        # Mismo trabajo (Argon2) que con un correo real: por el tiempo de
        # respuesta no se puede saber si el correo está registrado.
        gastar_tiempo_como_verificacion(contrasena)
        raise NoAutenticadoError(MENSAJE_CREDENCIALES)
    if not verificar_contrasena(contrasena, usuario.contrasena_hash) or usuario.estado != EstadoUsuario.ACTIVO:
        raise NoAutenticadoError(MENSAJE_CREDENCIALES)
    return crear_token_acceso(usuario.id_usuario, usuario.rol.value, usuario.token_version)


def cerrar_sesion(db: Session, id_usuario: int) -> None:
    """Invalida TODOS los tokens del usuario (en todos sus dispositivos)."""
    obtener_usuario(db, id_usuario).revocar_sesiones()
    confirmar(db)


# ------------------------------------------------- recuperar la contraseña
def solicitar_recuperacion(db: Session, correo: str) -> tuple[str, str, str] | None:
    """Genera el enlace de recuperación y devuelve ``(destinatario, enlace, nombre)``.

    NO envía el correo: el router lo manda en segundo plano (BackgroundTasks)
    después de responder. Así la respuesta tarda lo mismo exista o no el correo
    (si el envío fuera aquí, un correo real tardaría lo que tarda el SMTP).
    Devuelve ``None`` si no hay que enviar nada; el cliente no se entera.
    """
    usuario = repo.buscar_usuario_por_correo(db, correo)
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        return None
    # Un token creado hace menos de 5 min vence dentro de más de 25 min (vale 30).
    vence_despues_de = datetime.now(timezone.utc) + timedelta(
        minutes=MINUTOS_VIGENCIA_RECUPERACION - MINUTOS_ENTRE_RECUPERACIONES
    )
    if repo.hay_token_que_vence_despues(db, usuario.id_usuario, vence_despues_de):
        return None  # ya se envió uno hace poco: el enlace anterior sigue sirviendo
    token = _generar_token_recuperacion(db, usuario.id_usuario)
    destinatario = usuario.correo
    nombre = f"{usuario.nombres} {usuario.apellidos}".strip()
    # Primero se confirma: nunca sale un enlace con un token que no quedó guardado.
    confirmar(db)
    return destinatario, f"{settings.frontend_url.rstrip('/')}/restablecer?token={token}", nombre


def restablecer_contrasena(db: Session, token: str, nueva_contrasena: str) -> str:
    """Gastar el token y cambiar la contraseña es UNA sola transacción: si el
    cambio falla, el token no queda quemado y se puede volver a usar.
    Devuelve el correo de la cuenta (el router limpia sus intentos fallidos)."""
    try:
        id_usuario = consumir_token_recuperacion(db, token)
        correo = _aplicar_contrasena(db, id_usuario, nueva_contrasena)
    except Exception:
        db.rollback()
        raise
    confirmar(db)
    return correo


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


def _aplicar_contrasena(db: Session, id_usuario: int, nueva_contrasena: str) -> str:
    usuario = repo.obtener_usuario(db, id_usuario)
    # Una cuenta bloqueada o inactiva no puede "desbloquearse" cambiando la contraseña.
    if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
        raise SolicitudInvalidaError("Token inválido o expirado")
    usuario.contrasena_hash = contrasena_hash(nueva_contrasena)
    usuario.revocar_sesiones()  # un token robado antes del cambio ya no sirve
    correo = usuario.correo
    db.flush()
    return correo
