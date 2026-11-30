import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from app.core.security import hash_password, verify_password
from app.enums.comunes import TipoDocumento
from app.models.identidad import EstadoUsuario, Rol, Usuario
from app.repositories.identidad import TokenRecuperacionRepositorio, UsuarioRepositorio
from app.schemas.identidad import UsuarioActualizarPerfil, UsuarioRegistrar


class UsuarioError(Exception):
    """Error de negocio genérico del subsistema de identidad."""


class UsuarioNoEncontradoError(UsuarioError):
    pass


class CredencialesInvalidasError(UsuarioError):
    pass


class UsuarioInactivoError(UsuarioError):
    pass


class UsuarioService:
    def __init__(self, repo: UsuarioRepositorio):
        self.repo = repo

    def registrar(self, datos: UsuarioRegistrar) -> Usuario:
        if self.repo.get_by_correo(datos.correo):
            raise UsuarioError("El correo ya está registrado")

        if self.repo.get_by_numero_documento(datos.numero_documento):
            raise UsuarioError("El documento ya está registrado")

        usuario = Usuario(
            tipo_documento=datos.tipo_documento,
            numero_documento=datos.numero_documento,
            nombres=datos.nombres,
            apellidos=datos.apellidos,
            correo=datos.correo,
            telefono=datos.telefono,
            contrasena_hash=hash_password(datos.contrasena),
            rol=Rol.CLIENTE,                  # nunca se toma del cliente
            estado=EstadoUsuario.ACTIVO,
        )
        return self.repo.create(usuario)

    def iniciar_sesion(self, correo: str, contrasena: str) -> Usuario:
        usuario = self.repo.get_by_correo(correo)
        # Mismo mensaje para correo inexistente o contraseña incorrecta
        if usuario is None or not verify_password(contrasena, usuario.contrasena_hash):
            raise CredencialesInvalidasError("Credenciales inválidas")
        if usuario.estado != EstadoUsuario.ACTIVO:
            raise UsuarioInactivoError("La cuenta no está activa")
        return usuario

    def actualizar_perfil(self, id_usuario: int, datos: UsuarioActualizarPerfil) -> Usuario:
        usuario = self.repo.get_by_id(id_usuario)
        if usuario is None:
            raise UsuarioNoEncontradoError("Usuario no encontrado")

        # Regla: solo se pueden cambiar estos campos desde el perfil
        usuario.nombres = datos.nombres
        usuario.apellidos = datos.apellidos
        usuario.telefono = datos.telefono
        return self.repo.save(usuario)


class TokenRecuperacionService:
    def __init__(self, repo: TokenRecuperacionRepositorio):
        self.repo = repo

    def generar(self, usuario: Usuario, minutos_vigencia: int = 30) -> str:
        token_plano = secrets.token_urlsafe(32)  # solo se envía por correo, nunca se guarda
        self.repo.create(
            id_usuario=usuario.id_usuario,
            token_hash=self._hash(token_plano),
            fecha_expiracion=datetime.now(timezone.utc) + timedelta(minutes=minutos_vigencia),
        )
        return token_plano

    def es_valido(self, token_plano: str) -> bool:
        registro = self.repo.get_by_hash(self._hash(token_plano))
        if registro is None or registro.usado:
            return False
        return registro.fecha_expiracion > datetime.now(timezone.utc)

    def marcar_usado(self, token_plano: str) -> None:
        registro = self.repo.get_by_hash(self._hash(token_plano))
        if registro:
            registro.usado = True
            self.repo.save(registro)

    @staticmethod
    def _hash(token: str) -> str:
        # SHA-256 basta: el token ya es aleatorio y largo (no es una contraseña)
        return hashlib.sha256(token.encode()).hexdigest()