"""Una sola convención en los tres dominios (Identidad, Operación, Pagos).

- Errores de dominio en ``app/core/exceptions.py`` y un solo manejador en main.py.
- Los routers no tienen try/except para traducir errores ni HTTPException propios.
- Ningún dominio importa el modelo ORM ``Usuario`` de Identidad: usan ``UsuarioAutenticado``.
"""

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core import exceptions as ex
from app.core.security import UsuarioAutenticado
from app.enums import Rol
from app.main import app

APP = Path(__file__).resolve().parents[1] / "app"


@pytest.mark.parametrize(
    ("error", "codigo"),
    [
        (ex.SolicitudInvalidaError, 400),
        (ex.NoAutenticadoError, 401),
        (ex.PermisoDenegadoError, 403),
        (ex.NoEncontradoError, 404),
        (ex.ReglaNegocioError, 409),
        (ex.ServicioNoDisponibleError, 503),
    ],
)
def test_manejador_unico_de_errores(error, codigo) -> None:
    ruta = f"/_prueba_error_{codigo}"

    @app.get(ruta)
    def lanzar():
        raise error("mensaje de prueba")

    try:
        r = TestClient(app).get(ruta)
    finally:
        app.router.routes.pop()  # quita la ruta de prueba
    assert r.status_code == codigo
    assert r.json() == {"detail": "mensaje de prueba"}
    if codigo == 401:
        assert r.headers["www-authenticate"] == "Bearer"


def test_los_routers_no_traducen_errores_a_mano() -> None:
    for archivo in (APP / "routers").glob("*.py"):
        codigo = archivo.read_text(encoding="utf-8")
        assert "HTTPException" not in codigo, archivo.name
        assert "_a_http" not in codigo, archivo.name


def test_ningun_otro_dominio_importa_el_modelo_usuario() -> None:
    permitidos = {"models/identidad.py", "repositories/identidad.py", "services/identidad.py", "models/__init__.py"}
    for archivo in APP.rglob("*.py"):
        relativo = archivo.relative_to(APP).as_posix()
        if relativo in permitidos or relativo.startswith("core/") or "__pycache__" in relativo:
            continue
        codigo = archivo.read_text(encoding="utf-8")
        assert not re.search(r"from app\.models\.identidad import", codigo), relativo


def test_no_hay_errores_de_dominio_duplicados() -> None:
    for archivo in (APP / "services").glob("*.py"):
        codigo = archivo.read_text(encoding="utf-8")
        assert not re.search(r"^class \w+Error\(", codigo, re.M), f"{archivo.name} define sus propios errores"


def test_auth_service_ya_no_existe() -> None:
    assert not (APP / "services" / "auth_service.py").exists()


def test_usuario_autenticado_es_inmutable() -> None:
    usuario = UsuarioAutenticado(id_usuario=1, rol=Rol.ADMINISTRADOR)
    assert usuario.es_administrador()
    with pytest.raises(AttributeError):
        usuario.rol = Rol.CLIENTE  # type: ignore[misc]


# ------------------------------------------- primitivas en un solo lugar

@pytest.mark.parametrize(
    ("patron", "donde"),
    [
        (r"^def ahora_utc\(", "core/tiempo.py"),
        (r"^def a_utc\(", "core/tiempo.py"),
        (r"^def (_enum|columna_enum)\(", "models/restricciones.py"),
        (r"^Dinero = ", "schemas/base.py"),
        (r"^FechaHoraUtc = ", "schemas/base.py"),
    ],
)
def test_cada_primitiva_se_define_una_sola_vez(patron: str, donde: str) -> None:
    encontrados = [
        archivo.relative_to(APP).as_posix()
        for archivo in APP.rglob("*.py")
        if "__pycache__" not in archivo.parts and re.search(patron, archivo.read_text(encoding="utf-8"), re.M)
    ]
    assert encontrados == [donde]


def test_fechas_de_identidad_salen_en_utc_con_zona(cliente_bd) -> None:
    """Antes ``fechaRegistro`` salía sin zona (SQLite) y el navegador la leía como hora local."""
    from tests.test_identidad import cabecera, registrar

    registrar(cliente_bd)
    fecha = cliente_bd.get("/api/v1/usuarios/me", headers=cabecera(cliente_bd)).json()["fechaRegistro"]
    assert fecha.endswith("Z")


def test_nombres_largos_como_en_conductores(cliente_bd) -> None:
    from tests.test_identidad import registrar

    largo = "Ana " + "María " * 12  # ~76 letras: antes el límite era 30
    r = registrar(cliente_bd, nombres=largo.strip(), apellidos="De la Torre " * 6, telefono="+57 300 123 4567")
    assert r.status_code == 201, r.text
    assert registrar(cliente_bd, correo="x@y.co", numeroDocumento="777777", nombres="A" * 81).status_code == 422
