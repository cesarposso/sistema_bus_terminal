"""Configuración común de pytest."""

import os

# Modo de pruebas explícito: deja cargar la configuración sin SECRET_KEY real
# (cada prueba pone su propia clave). Debe ir ANTES de importar la app.
os.environ["ENTORNO"] = "pruebas"

import pytest  # noqa: E402

from app.core.limitador import limitador  # noqa: E402


@pytest.fixture(autouse=True)
def _limitador_limpio():
    """Cada prueba empieza sin intentos acumulados (si no, el límite de
    /auth y de registro se agotaría entre pruebas y saldrían 429)."""
    limitador.reiniciar()
    yield
    limitador.reiniciar()
