from app.core.security import crear_token_acceso
from app.models.identidad import Usuario
from app.services.identidad import UsuarioService


class AuthService:
    def __init__(self, usuario_service: UsuarioService):
        self.usuario_service = usuario_service

    def iniciar_sesion(self, correo: str, contrasena: str) -> str:
        usuario = self.usuario_service.iniciar_sesion(correo, contrasena)
        return crear_token_acceso(usuario.id_usuario, usuario.rol.value)