"""Configuración común de pytest."""

import os

# Modo de pruebas explícito: deja cargar la configuración sin SECRET_KEY real
# (cada prueba pone su propia clave). Debe ir ANTES de importar la app.
os.environ["ENTORNO"] = "pruebas"

from collections.abc import Generator  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

import app.models  # noqa: E402,F401 - registra todos los modelos en Base.metadata
from app.core.config import settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
from app.core.limitador import limitador  # noqa: E402
from app.main import app  # noqa: E402

CLAVE_DE_PRUEBA = "clave-solo-para-pruebas-1234567890"


@pytest.fixture(autouse=True)
def _limitador_limpio():
    """Cada prueba empieza sin intentos acumulados (si no, el límite de
    /auth y de registro se agotaría entre pruebas y saldrían 429)."""
    limitador.reiniciar()
    yield
    limitador.reiniciar()


# ------------------------------------------------- base de datos de prueba
# Todas las pruebas usan esto: SQLite en memoria, nueva en cada prueba, así no
# tocan la base real ni dependen unas de otras. Cada archivo de pruebas arma su
# propio ``client`` encima de ``cliente_bd`` con los reemplazos que necesite
# (notificaciones falsas, pasarela falsa, admin simulado...).

@pytest.fixture
def sesion(monkeypatch: pytest.MonkeyPatch) -> Generator[sessionmaker, None, None]:
    """Fábrica de sesiones sobre una base SQLite en memoria recién creada."""
    monkeypatch.setattr(settings, "secret_key", CLAVE_DE_PRUEBA)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, autoflush=False)
    engine.dispose()


@pytest.fixture
def cliente_bd(sesion: sessionmaker) -> Generator[TestClient, None, None]:
    """TestClient de la API conectado a la base de prueba. Al terminar borra
    TODOS los reemplazos de dependencias (también los que agregue cada archivo)."""

    def db_prueba() -> Generator[Session, None, None]:
        db = sesion()
        try:
            yield db
        finally:
            db.close()

    anteriores = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = db_prueba
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(anteriores)
