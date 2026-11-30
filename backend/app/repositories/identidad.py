from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.identidad import Usuario, TokenRecuperacion


class UsuarioRepositorio:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, id_usuario: int) -> Usuario | None:
        return self.db.get(Usuario, id_usuario)

    def get_by_correo(self, correo: str) -> Usuario | None:
        return self.db.scalar(select(Usuario).where(Usuario.correo == correo))

    def get_by_numero_documento(self, numero_documento: str) -> Usuario | None:
        return self.db.scalar(
            select(Usuario).where(Usuario.numero_documento == numero_documento)
        )

    def create(self, usuario: Usuario) -> Usuario:
        self.db.add(usuario)
        return self._commit(usuario)

    def save(self, usuario: Usuario) -> Usuario:
        return self._commit(usuario)

    def _commit(self, obj):
        try:
            self.db.commit()
        except SQLAlchemyError:
            self.db.rollback()
            raise
        self.db.refresh(obj)
        return obj


class TokenRecuperacionRepositorio:
    def __init__(self, db: Session):
        self.db = db

    def create(self, id_usuario: int, token_hash: str, fecha_expiracion) -> TokenRecuperacion:
        registro = TokenRecuperacion(
            id_usuario=id_usuario,
            token_hash=token_hash,
            fecha_expiracion=fecha_expiracion,
        )
        self.db.add(registro)
        self.db.commit()
        self.db.refresh(registro)
        return registro

    def get_by_hash(self, token_hash: str) -> TokenRecuperacion | None:
        return self.db.scalar(
            select(TokenRecuperacion).where(TokenRecuperacion.token_hash == token_hash)
        )

    def save(self, registro: TokenRecuperacion) -> TokenRecuperacion:
        self.db.commit()
        self.db.refresh(registro)
        return registro