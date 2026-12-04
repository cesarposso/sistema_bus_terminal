"""Fechas y horas: UNA sola definición para todos los dominios.

Regla del proyecto: en la base y en el JSON todo va en UTC con zona horaria.
"""

from datetime import datetime, timezone


def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


def a_utc(momento: datetime) -> datetime:
    """Devuelve la fecha en UTC con zona horaria.

    SQLite (la base de las pruebas) devuelve las fechas SIN zona horaria; como
    siempre guardamos en UTC, a una fecha sin zona se le pone UTC.
    """
    if momento.tzinfo is None:
        return momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(timezone.utc)
