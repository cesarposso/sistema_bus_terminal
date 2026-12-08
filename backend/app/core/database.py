import os
import sqlite3
import unicodedata
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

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


es_sqlite = settings.database_url.startswith("sqlite")
en_vercel = bool(os.getenv("VERCEL"))
usa_pooler_supabase = ":6543" in settings.database_url or "pooler.supabase.com" in settings.database_url

connect_args: dict[str, object] = {"check_same_thread": False} if es_sqlite else {}
if not es_sqlite and (en_vercel or usa_pooler_supabase):
    # Supavisor en modo transaction (:6543) no soporta sentencias preparadas persistentes.
    connect_args["prepare_threshold"] = None

opciones_engine: dict[str, object] = {"connect_args": connect_args}
if not es_sqlite and en_vercel:
    opciones_engine["poolclass"] = NullPool
else:
    # pool_pre_ping: si PostgreSQL se reinició, la conexión vieja se descarta y se
    # abre otra, en vez de responder 500 en la primera petición.
    opciones_engine["pool_pre_ping"] = True

engine = create_engine(settings.database_url, **opciones_engine)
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
