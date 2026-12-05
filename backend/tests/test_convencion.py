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


# ------------------------------------------- límites entre dominios

DOMINIOS = ("identidad", "operacion", "pagos", "ventas")


def _dominio_de(nombre_archivo: str) -> str:
    return nombre_archivo.removesuffix(".py").split("_")[0]  # ventas_puertos -> ventas


def test_un_servicio_solo_usa_el_repositorio_y_los_modelos_de_su_dominio() -> None:
    """Cada dominio habla con los otros por sus SERVICIOS (o por puertos), nunca
    leyendo sus tablas. Así, si mañana un dominio es un microservicio aparte,
    solo se cambia esa llamada. Antes Ventas leía ``repositories.pagos`` y
    ``models.operacion.Silla`` directamente."""
    for archivo in (APP / "services").glob("*.py"):
        if archivo.name == "__init__.py":
            continue
        propio = _dominio_de(archivo.name)
        codigo = archivo.read_text(encoding="utf-8")
        for otro in DOMINIOS:
            if otro == propio:
                continue
            for capa in ("repositories", "models"):
                patron = rf"^\s*(from app\.{capa}\.{otro} import|from app\.{capa} import .*\b{otro}\b)"
                assert not re.search(patron, codigo, re.M), f"{archivo.name} importa {capa}.{otro}"


def test_los_puertos_de_ventas_viven_aparte() -> None:
    from app.services import ventas, ventas_puertos

    assert hasattr(ventas_puertos, "ComprasDeVentas") and hasattr(ventas_puertos, "TiquetesDeViaje")
    assert not hasattr(ventas, "ComprasDeVentas") and not hasattr(ventas, "TiquetesDeViaje")


def test_guardar_se_define_una_sola_vez() -> None:
    encontrados = [
        archivo.relative_to(APP).as_posix()
        for archivo in (APP / "repositories").glob("*.py")
        if re.search(r"^def guardar\(", archivo.read_text(encoding="utf-8"), re.M)
    ]
    assert encontrados == ["repositories/comun.py"]
