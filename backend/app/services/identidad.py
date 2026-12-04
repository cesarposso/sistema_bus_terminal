import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError

from app.core.security import contrasena_hash, verificar_contrasena
from app.externos.notificaciones import ServicioNotificaciones
from app.models.identidad import EstadoUsuario, Rol, Usuario, a_utc
from app.repositories.identidad import TokenRecuperacionRepositorio, UsuarioRepositorio
from app.schemas.identidad import UsuarioActualizarPerfil, UsuarioRegistrar


class UsuarioError(Exception):
    """Error de negocio genérico del subsistema de identidad."""


class UsuarioDuplicadoError(UsuarioError):
    pass


class UsuarioNoEncontradoError(UsuarioError):
    pass


class CredencialesInvalidasError(UsuarioError):
    pass


class UsuarioInactivoError(UsuarioError):
    pass


class TokenRecuperacionInvalidoError(UsuarioError):
    pass


class PermisoDenegadoError(UsuarioError):
    """La acción no está permitida para quien la pide (-> HTTP 403)."""


# Un solo mensaje para correo inexistente, contraseña mala o cuenta bloqueada:
# así nadie puede averiguar qué cuentas existen ni cuáles están bloqueadas.
MENSAJE_CREDENCIALES = "Credenciales inválidas"


class UsuarioService:
    def __init__(self, repo: UsuarioRepositorio):
        self.repo = repo

    def registrar(self, datos: UsuarioRegistrar) -> Usuario:
        if self.repo.get_by_correo(datos.correo):
            raise UsuarioDuplicadoError("El correo ya está registrado")

        if self.repo.get_by_numero_documento(datos.numero_documento):
            raise UsuarioDuplicadoError("El documento ya está registrado")

        usuario = Usuario(
            tipo_documento=datos.tipo_documento,
            numero_documento=datos.numero_documento,
            nombres=datos.nombres,
            apellidos=datos.apellidos,
            correo=datos.correo.lower(),
            telefono=datos.telefono,
            contrasena_hash=contrasena_hash(datos.contrasena),
            rol=Rol.CLIENTE,  # nunca se toma del cliente
            estado=EstadoUsuario.ACTIVO,
        )
        try:
            return self.repo.create(usuario)
        except IntegrityError as error:
            # Dos registros iguales al mismo tiempo: ambos pasan las validaciones
            # de arriba, pero la base (índices únicos) solo deja guardar uno.
            raise UsuarioDuplicadoError("El correo o el documento ya está registrado") from error

    def iniciar_sesion(self, correo: str, contrasena: str) -> Usuario:
        usuario = self.repo.get_by_correo(correo)
        # Mismo mensaje para correo inexistente o contraseña incorrecta
        if usuario is None or not verificar_contrasena(contrasena, usuario.contrasena_hash):
            raise CredencialesInvalidasError(MENSAJE_CREDENCIALES)
        if usuario.estado != EstadoUsuario.ACTIVO:
            raise UsuarioInactivoError(MENSAJE_CREDENCIALES)
        return usuario

    def obtener(self, id_usuario: int) -> Usuario:
        usuario = self.repo.get_by_id(id_usuario)
        if usuario is None:
            raise UsuarioNoEncontradoError("Usuario no encontrado")
        return usuario

    def listar(self) -> list[Usuario]:
        return self.repo.listar()

    def actualizar_perfil(self, id_usuario: int, datos: UsuarioActualizarPerfil) -> Usuario:
        usuario = self.obtener(id_usuario)
        # Regla: solo se pueden cambiar estos campos desde el perfil
        usuario.nombres = datos.nombres
        usuario.apellidos = datos.apellidos
        usuario.telefono = datos.telefono
        return self.repo.save(usuario)

    def cambiar_estado(self, id_usuario: int, estado: EstadoUsuario, id_admin: int) -> Usuario:
        if id_usuario == id_admin:
            # Evita que el único administrador se bloquee a sí mismo
            raise UsuarioError("No puedes cambiar el estado de tu propia cuenta")
        usuario = self.obtener(id_usuario)
        if usuario.es_administrador():
            # Un administrador no puede bloquear a otro (ni sacarlo del sistema).
            # Si de verdad hay que hacerlo, se hace a mano en la base de datos.
            raise PermisoDenegadoError("No se puede cambiar el estado de otro administrador")
        usuario.estado = estado
        if estado != EstadoUsuario.ACTIVO:
            usuario.revocar_sesiones()
        return self.repo.save(usuario)

    def cambiar_contrasena(self, id_usuario: int, nueva_contrasena: str) -> Usuario:
        usuario = self.obtener(id_usuario)
        usuario.contrasena_hash = contrasena_hash(nueva_contrasena)
        usuario.revocar_sesiones()  # un token robado antes del cambio ya no sirve
        return self.repo.save(usuario)

    def cerrar_sesion(self, usuario: Usuario) -> None:
        usuario.revocar_sesiones()
        self.repo.save(usuario)


class TokenRecuperacionService:
    def __init__(self, repo: TokenRecuperacionRepositorio):
        self.repo = repo

    def generar(self, usuario: Usuario, minutos_vigencia: int = 30) -> str:
        self.repo.invalidar_pendientes(usuario.id_usuario)
        token_plano = secrets.token_urlsafe(32)  # solo se envía por correo, nunca se guarda
        self.repo.create(
            id_usuario=usuario.id_usuario,
            token_hash=self.hash_token(token_plano),
            fecha_expiracion=datetime.now(timezone.utc) + timedelta(minutes=minutos_vigencia),
        )
        return token_plano

    def consumir(self, token_plano: str) -> int:
        """Valida el token, lo marca como usado y devuelve el id del usuario.

        Se marca como usado con un solo UPDATE condicional ("si todavía no está
        usado"). Si llegan dos peticiones con el mismo token al mismo tiempo,
        la base solo deja que UNA lo cambie; la otra recibe "Token inválido".
        """
        registro = self.repo.marcar_usado(self.hash_token(token_plano))
        if registro is None or a_utc(registro.fecha_expiracion) <= datetime.now(timezone.utc):
            raise TokenRecuperacionInvalidoError("Token inválido o expirado")
        return registro.id_usuario

    @staticmethod
    def hash_token(token: str) -> str:
        # SHA-256 basta: el token ya es aleatorio y largo (no es una contraseña)
        return hashlib.sha256(token.encode()).hexdigest()


class RecuperacionService:
    """Orquesta la recuperación de contraseña: usuario + token + correo."""

    def __init__(
        self,
        usuarios: UsuarioService,
        tokens: TokenRecuperacionService,
        notificaciones: ServicioNotificaciones,
    ):
        self.usuarios = usuarios
        self.tokens = tokens
        self.notificaciones = notificaciones

    def solicitar(self, correo: str) -> None:
        usuario = self.usuarios.repo.get_by_correo(correo)
        # No se avisa si el correo existe o no: evita enumerar usuarios
        if usuario is None or usuario.estado != EstadoUsuario.ACTIVO:
            return
        token = self.tokens.generar(usuario)
        # TODO: cuando exista el frontend, usar la URL real de la pantalla de restablecer
        self.notificaciones.enviar_recuperacion(usuario.correo, f"/restablecer?token={token}")

    def restablecer(self, token: str, nueva_contrasena: str) -> None:
        id_usuario = self.tokens.consumir(token)
        self.usuarios.cambiar_contrasena(id_usuario, nueva_contrasena)
