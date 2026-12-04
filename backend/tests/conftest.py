"""Configuración común de pytest."""

import pytest

from app.core.limitador import limitador


@pytest.fixture(autouse=True)
def _limitador_limpio():
    """Cada prueba empieza sin intentos acumulados (si no, el límite de
    /auth y de registro se agotaría entre pruebas y saldrían 429)."""
    limitador.reiniciar()
    yield
    limitador.reiniciar()
