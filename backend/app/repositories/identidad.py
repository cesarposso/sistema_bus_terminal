"""Acceso a datos del dominio Identidad.

Regla de la Unidad de Trabajo (igual que Operación y Pagos): el repositorio
NUNCA hace ``commit()``. Solo ``flush()`` (manda los cambios a la base dentro
de la transacción abierta y asigna ids). Quien confirma o deshace es el
servicio, porque es el único que sabe dónde termina la operación completa.
"""

from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.identidad import TokenRecuperacion, Usuario


def _enviar(db: Session, obj):
    db.flush()
    return obj


class UsuarioRepositorio:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, id_usuario: int) -> Usuario | None:
        return self.db.get(Usuario, id_usuario)

    def get_by_correo(self, correo: str) -> Usuario | None:
        return self.db.scalar(select(Usuario).where(Usuario.correo == correo.lower()))

    def get_by_numero_documento(self, numero_documento: str) -> Usuario | None:
        return self.db.scalar(
            select(Usuario).where(Usuario.numero_documento == numero_documento)
        )

    def listar(self) -> list[Usuario]:
        return list(self.db.scalars(select(Usuario).order_by(Usuario.id_usuario)))

    def create(self, usuario: Usuario) -> Usuario:
        self.db.add(usuario)
        return _enviar(self.db, usuario)

    def save(self, usuario: Usuario) -> Usuario:
        return _enviar(self.db, usuario)


class TokenRecuperacionRepositorio:
    def __init__(self, db: Session):
        self.db = db

    def create(self, id_usuario: int, token_hash: str, fecha_expiracion: datetime) -> TokenRecuperacion:
        registro = TokenRecuperacion(
            id_usuario=id_usuario,
            token_hash=token_hash,
            fecha_expiracion=fecha_expiracion,
        )
        self.db.add(registro)
        return _enviar(self.db, registro)

    def get_by_hash(self, token_hash: str) -> TokenRecuperacion | None:
        return self.db.scalar(
            select(TokenRecuperacion).where(TokenRecuperacion.token_hash == token_hash)
        )

    def marcar_usado(self, token_hash: str) -> TokenRecuperacion | None:
        """Marca el token como usado SOLO si aún no lo estaba (operación atómica).

        Devuelve el registro si esta llamada fue la que lo consumió; ``None`` si
        no existe o si ya se había usado.

        No confirma: en PostgreSQL el UPDATE deja la fila bloqueada hasta que el
        servicio haga commit (o rollback), así otra petición con el mismo token
        espera y luego ve ``usado = true``.
        """
        resultado = self.db.execute(
            update(TokenRecuperacion)
            .where(TokenRecuperacion.token_hash == token_hash, TokenRecuperacion.usado.is_(False))
            .values(usado=True)
        )
        if resultado.rowcount != 1:
            return None
        return self.get_by_hash(token_hash)

    def invalidar_pendientes(self, id_usuario: int) -> None:
        """Marca como usados los tokens anteriores del usuario (solo vale el último)."""
        self.db.execute(
            update(TokenRecuperacion)
            .where(TokenRecuperacion.id_usuario == id_usuario, TokenRecuperacion.usado.is_(False))
            .values(usado=True)
        )

    def save(self, registro: TokenRecuperacion) -> TokenRecuperacion:
        return _enviar(self.db, registro)
