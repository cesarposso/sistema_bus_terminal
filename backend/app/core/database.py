import sqlite3
import unicodedata
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


def normalizar_texto(texto: str | None) -> str | None:
    """Normaliza tildes y mayúsculas para búsquedas e índices consistentes en SQLite."""
    if texto is None:
        return None
    sin_tildes = "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c))
    return sin_tildes.casefold()


class Base(DeclarativeBase):
    pass


@event.listens_for(Engine, "connect")
def _activar_llaves_foraneas_sqlite(conexion_dbapi, _registro) -> None:
    """SQLite NO revisa las llaves foráneas a menos que se active en cada conexión.

    PostgreSQL siempre las revisa; con esto SQLite (desarrollo y pruebas) se
    comporta igual y además normaliza ``lower()`` Unicode/tildes en español.
    """
    if isinstance(conexion_dbapi, sqlite3.Connection):
        conexion_dbapi.create_function("lower", 1, normalizar_texto, deterministic=True)
        cursor = conexion_dbapi.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=5000")
        if ":memory:" not in settings.database_url:
            try:
                cursor.execute("PRAGMA journal_mode=WAL")
            except sqlite3.OperationalError:
                pass
        cursor.close()


connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

# pool_pre_ping: si PostgreSQL se reinició, la conexión vieja se descarta y se
# abre otra, en vez de responder 500 en la primera petición.
engine = create_engine(settings.database_url, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def confirmar(db: Session) -> None:
    """Cierra la unidad de trabajo: commit, o rollback si la base lo rechaza.

    Solo los SERVICIOS la llaman; los repositorios hacen ``flush()`` y nada más.
    """
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
