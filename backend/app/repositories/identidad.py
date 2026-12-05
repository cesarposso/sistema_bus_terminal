"""Acceso a datos del dominio Identidad (mismo estilo que Operación y Pagos).

Regla de la Unidad de Trabajo: el repositorio NUNCA hace ``commit()``. Solo
``flush()`` (manda los cambios dentro de la transacción abierta y asigna ids).
Quien confirma o deshace es el servicio (ver docs/TRANSACCIONES.md).
"""

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.identidad import TokenRecuperacion, Usuario


def guardar(db: Session, entidad: Usuario | TokenRecuperacion) -> None:
    db.add(entidad)
    db.flush()  # asigna el id sin cerrar la transacción


# ------------------------------------------------------------------ usuarios
def obtener_usuario(db: Session, id_usuario: int) -> Usuario | None:
    return db.get(Usuario, id_usuario)


def buscar_usuario_por_correo(db: Session, correo: str) -> Usuario | None:
    return db.scalar(select(Usuario).where(Usuario.correo == correo.lower()))


def buscar_usuario_por_documento(db: Session, numero_documento: str) -> Usuario | None:
    return db.scalar(select(Usuario).where(Usuario.numero_documento == numero_documento))


def listar_usuarios(db: Session) -> list[Usuario]:
    return list(db.scalars(select(Usuario).order_by(Usuario.id_usuario)))


# ------------------------------------------------- tokens de recuperación
def obtener_token_por_hash(db: Session, token_hash: str) -> TokenRecuperacion | None:
    return db.scalar(select(TokenRecuperacion).where(TokenRecuperacion.token_hash == token_hash))


def marcar_token_usado(db: Session, token_hash: str) -> TokenRecuperacion | None:
    """Marca el token como usado SOLO si aún no lo estaba (operación atómica).

    Devuelve el registro si esta llamada fue la que lo consumió; ``None`` si no
    existe o ya se había usado. No confirma: en PostgreSQL el UPDATE deja la
    fila bloqueada hasta el commit del servicio, así otra petición con el mismo
    token espera y luego ve ``usado = true``.
    """
    resultado = db.execute(
        update(TokenRecuperacion)
        .where(TokenRecuperacion.token_hash == token_hash, TokenRecuperacion.usado.is_(False))
        .values(usado=True)
    )
    if resultado.rowcount != 1:
        return None
    return obtener_token_por_hash(db, token_hash)


def invalidar_tokens_pendientes(db: Session, id_usuario: int) -> None:
    """Marca como usados los tokens anteriores del usuario (solo vale el último)."""
    db.execute(
        update(TokenRecuperacion)
        .where(TokenRecuperacion.id_usuario == id_usuario, TokenRecuperacion.usado.is_(False))
        .values(usado=True)
    )
