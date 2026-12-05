"""Ayudas comunes a todos los repositorios (una sola definición)."""

from sqlalchemy.orm import Session


def guardar(db: Session, entidad: object) -> None:
    """Agrega la entidad y hace ``flush()``: asigna el id sin cerrar la transacción.

    El commit lo hace SIEMPRE el servicio con ``confirmar(db)``.
    """
    db.add(entidad)
    db.flush()
