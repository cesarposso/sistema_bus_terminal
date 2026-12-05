"""Pruebas de la segunda auditoría de seguridad (rama fix/seguridad-backend-2).

1. Tokens de recuperación tapados en la consola y memoria acotada.
2. JWT revocables (logout, cambio de contraseña, bloqueo).
3. SECRET_KEY validada al arrancar.
4. CORS sin "*", métodos/cabeceras acotados y /docs apagado en producción.
5. IntegrityError -> 409, un admin no bloquea a otro, login con mensaje único.
"""

import logging
from decimal import Decimal

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, settings, validar_configuracion
from app.core.exceptions import ServicioNoDisponibleError
from app.enums import EstadoUsuario, MetodoPago, Rol
from app.externos import notificaciones as modulo_notificaciones
from app.externos.notificaciones import NotificacionesConsola, get_notificaciones, ocultar_tokens
from app.externos.pasarela_pago import PasarelaSimulada
from app.main import opciones_documentacion
from app.services import operacion as servicio_operacion
from tests.test_identidad import (  # noqa: F401 - fixtures compartidas
    API,
    CONTRASENA,
    cabecera,
    cambiar_en_bd,
    client,
    crear_admin,
    login,
    notificaciones,
    registrar,
    token_del_correo,
)

CLAVE_LARGA = "k" * 40


# ------------------------------------------------ 1. notificaciones y memoria

def test_la_consola_no_muestra_el_token(caplog: pytest.LogCaptureFixture, monkeypatch) -> None:
    monkeypatch.setattr(settings, "mostrar_enlaces_en_consola", False)
    consola = NotificacionesConsola()
    logger = logging.getLogger("notificaciones.consola")
    logger.addHandler(caplog.handler)
    try:
        consola.enviar_recuperacion("ana@correo.com", "/restablecer?token=SECRETO-123")
    finally:
        logger.removeHandler(caplog.handler)
    assert "SECRETO-123" not in caplog.text
    assert "token=***" in caplog.text


def test_ocultar_tokens() -> None:
    assert ocultar_tokens("/restablecer?token=abc_DEF-1&x=2") == "/restablecer?token=***&x=2"


def test_enlace_completo_solo_si_se_pide_y_en_desarrollo(caplog, monkeypatch) -> None:
    logger = logging.getLogger("notificaciones.consola")
    logger.addHandler(caplog.handler)
    try:
        monkeypatch.setattr(settings, "mostrar_enlaces_en_consola", True)
        monkeypatch.setattr(settings, "entorno", "desarrollo")
        NotificacionesConsola().enviar_recuperacion("a@b.co", "/r?token=VISIBLE")
        monkeypatch.setattr(settings, "entorno", "produccion")
        NotificacionesConsola().enviar_recuperacion("a@b.co", "/r?token=OCULTO")
    finally:
        logger.removeHandler(caplog.handler)
    assert "VISIBLE" in caplog.text
    assert "OCULTO" not in caplog.text


def test_historial_de_correos_acotado() -> None:
    consola = NotificacionesConsola()
    for i in range(NotificacionesConsola.MAXIMO_GUARDADOS + 30):
        consola.enviar_correo("a@b.co", "asunto", f"cuerpo {i}")
    assert len(consola.enviados) == NotificacionesConsola.MAXIMO_GUARDADOS
    assert consola.enviados[-1][2] == f"cuerpo {NotificacionesConsola.MAXIMO_GUARDADOS + 29}"


def test_pasarela_simulada_acotada(monkeypatch) -> None:
    monkeypatch.setattr(PasarelaSimulada, "MAXIMO_TRANSACCIONES", 5)
    pasarela = PasarelaSimulada()
    for i in range(8):
        pasarela.cobrar(Decimal("1000"), MetodoPago.PSE, f"P{i}")
    assert len(pasarela._transacciones) == 5
    assert pasarela.consultar_transaccion("P0") is None  # la más vieja se olvidó
    assert pasarela.consultar_transaccion("P7").aprobada


def test_fuera_de_desarrollo_se_exige_correo_real(monkeypatch) -> None:
    monkeypatch.setattr(settings, "entorno", "produccion")
    monkeypatch.setattr(settings, "smtp_host", "")
    with pytest.raises(ServicioNoDisponibleError, match="correo"):
        get_notificaciones()
    monkeypatch.setattr(settings, "secret_key", CLAVE_LARGA)
    monkeypatch.setattr(settings, "database_url", "postgresql+psycopg://u@localhost/bd")
    with pytest.raises(RuntimeError, match="SMTP"):
        validar_configuracion()
    monkeypatch.setattr(settings, "smtp_host", "smtp.ejemplo.com")
    monkeypatch.setattr(settings, "smtp_remitente", "no-responder@ejemplo.com")
    with pytest.raises(RuntimeError, match="https"):
        validar_configuracion()  # CORS y FRONTEND_URL siguen en http://localhost
    monkeypatch.setattr(settings, "cors_origins", "https://bus.ejemplo.com")
    monkeypatch.setattr(settings, "frontend_url", "https://bus.ejemplo.com")
    validar_configuracion()  # ya no falla
    assert isinstance(get_notificaciones(), modulo_notificaciones.NotificacionesSMTP)


# ------------------------------------------------------- 2. JWT revocables

def test_logout_invalida_el_token(client: TestClient) -> None:
    registrar(client)
    headers = cabecera(client)
    assert client.get(f"{API}/usuarios/me", headers=headers).status_code == 200
    assert client.post(f"{API}/auth/logout", headers=headers).status_code == 200
    assert client.get(f"{API}/usuarios/me", headers=headers).status_code == 401
    # Volver a iniciar sesión da un token nuevo que sí sirve.
    assert client.get(f"{API}/usuarios/me", headers=cabecera(client)).status_code == 200


def test_restablecer_contrasena_cierra_sesiones_robadas(
    client: TestClient, notificaciones: NotificacionesConsola
) -> None:
    registrar(client)
    robado = cabecera(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    r = client.post(
        f"{API}/auth/restablecer",
        json={"token": token_del_correo(notificaciones), "nuevaContrasena": "NuevaClave99"},
    )
    assert r.status_code == 200, r.text
    assert client.get(f"{API}/usuarios/me", headers=robado).status_code == 401
    assert client.get(f"{API}/usuarios/me", headers=cabecera(client, contrasena="NuevaClave99")).status_code == 200


def test_bloquear_usuario_revoca_su_token_aunque_lo_reactiven(client: TestClient, sesion: sessionmaker) -> None:
    registrar(client)
    token_ana = cabecera(client)
    admin = crear_admin(client, sesion)
    id_ana = client.get(f"{API}/usuarios/me", headers=token_ana).json()["idUsuario"]
    client.patch(f"{API}/usuarios/{id_ana}/estado", json={"estado": "BLOQUEADO"}, headers=admin)
    client.patch(f"{API}/usuarios/{id_ana}/estado", json={"estado": "ACTIVO"}, headers=admin)
    assert client.get(f"{API}/usuarios/me", headers=token_ana).status_code == 401


def test_token_sin_version_se_rechaza(client: TestClient) -> None:
    import jwt

    registrar(client)
    id_ana = client.get(f"{API}/usuarios/me", headers=cabecera(client)).json()["idUsuario"]
    viejo = jwt.encode({"sub": str(id_ana), "rol": "CLIENTE"}, settings.secret_key, algorithm="HS256")
    assert client.get(f"{API}/usuarios/me", headers={"Authorization": f"Bearer {viejo}"}).status_code == 401


# ------------------------------------------------------------- 3. SECRET_KEY

@pytest.mark.parametrize("clave", ["", "1234", "x" * 31])
def test_secret_key_corta_no_deja_arrancar(clave: str) -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY"):
        Settings(_env_file=None, entorno="desarrollo", secret_key=clave)


def test_secret_key_valida_y_modo_pruebas() -> None:
    assert Settings(_env_file=None, entorno="desarrollo", secret_key="x" * 32).secret_key
    assert Settings(_env_file=None, entorno="pruebas", secret_key="").entorno == "pruebas"


# ------------------------------------------------------------- 4. CORS y /docs

@pytest.mark.parametrize("origenes", ["*", "http://localhost:5173, *"])
def test_cors_no_acepta_comodin(origenes: str) -> None:
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(_env_file=None, entorno="pruebas", cors_origins=origenes)


def test_cors_no_refleja_origenes_desconocidos(client: TestClient) -> None:
    r = client.options(
        f"{API}/usuarios/me",
        headers={"Origin": "https://malicioso.com", "Access-Control-Request-Method": "GET"},
    )
    assert r.headers.get("access-control-allow-origin") != "https://malicioso.com"
    permitido = client.options(
        f"{API}/usuarios/me",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert permitido.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_docs_apagado_en_produccion() -> None:
    cliente = TestClient(FastAPI(**opciones_documentacion(es_desarrollo=False)))
    for ruta in ("/docs", "/redoc", "/openapi.json"):
        assert cliente.get(ruta).status_code == 404
    cliente_dev = TestClient(FastAPI(**opciones_documentacion(es_desarrollo=True)))
    assert cliente_dev.get("/openapi.json").status_code == 200


# ------------------------------- 5. 409, admin contra admin, mensaje del login

def test_carrera_en_unique_responde_409_y_no_500(client: TestClient, sesion: sessionmaker, monkeypatch) -> None:
    admin = crear_admin(client, sesion)
    bus = {"placa": "SXT123", "numeroInterno": "101", "marca": "Marcopolo", "modelo": 2022, "capacidad": 40}
    assert client.post(f"{API}/operacion/buses", json=bus, headers=admin).status_code == 201
    # Simula la carrera: la validación del servicio "no ve" el bus que ya existe.
    monkeypatch.setattr(servicio_operacion.repo, "buscar_bus_por_placa_o_numero", lambda *a: None)
    r = client.post(f"{API}/operacion/buses", json=bus, headers=admin)
    assert r.status_code == 409
    assert "SXT123" not in r.text and "UNIQUE" not in r.text.upper()


def test_admin_no_puede_bloquear_a_otro_admin(client: TestClient, sesion: sessionmaker) -> None:
    admin = crear_admin(client, sesion)
    registrar(client, correo="admin2@correo.com", numeroDocumento="9990002")
    cambiar_en_bd(sesion, "admin2@correo.com", rol=Rol.ADMINISTRADOR)
    id_admin2 = client.get(f"{API}/usuarios/me", headers=cabecera(client, "admin2@correo.com")).json()["idUsuario"]
    r = client.patch(f"{API}/usuarios/{id_admin2}/estado", json={"estado": "BLOQUEADO"}, headers=admin)
    assert r.status_code == 403
    assert login(client, "admin2@correo.com").status_code == 200


def test_login_bloqueado_con_clave_correcta_da_el_mismo_mensaje(client: TestClient, sesion: sessionmaker) -> None:
    registrar(client)
    registrar(client, correo="beto@correo.com", numeroDocumento="5550001")
    cambiar_en_bd(sesion, "ana@correo.com", estado=EstadoUsuario.BLOQUEADO)
    bloqueada = login(client)  # contraseña correcta, cuenta bloqueada
    mala = login(client, "beto@correo.com", "OtraClave123")
    assert bloqueada.status_code == mala.status_code == 401
    assert bloqueada.json() == mala.json()
