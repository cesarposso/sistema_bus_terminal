"""Pruebas del dominio Identidad: registro, sesión (JWT), perfil, recuperación
de contraseña y administración de usuarios.

Usan una base SQLite en memoria (no tocan la base real), una SECRET_KEY de
prueba y un servicio de notificaciones falso para leer el correo de recuperación.
"""

import re
from collections.abc import Generator
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - registra los modelos
from app.core import security
from app.core.config import settings
from app.core.database import Base, get_db
from app.enums import EstadoUsuario, Rol
from app.externos.notificaciones import NotificacionesConsola, get_notificaciones
from app.main import app
from app.models.identidad import TokenRecuperacion, Usuario

API = "/api/v1"
CONTRASENA = "Clave1234"


# ---------- Fixtures ----------

@pytest.fixture
def notificaciones() -> NotificacionesConsola:
    return NotificacionesConsola()


@pytest.fixture
def sesion(monkeypatch: pytest.MonkeyPatch) -> Generator[sessionmaker, None, None]:
    monkeypatch.setattr(settings, "secret_key", "clave-solo-para-pruebas-1234567890")
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, autoflush=False)
    engine.dispose()


@pytest.fixture
def client(sesion: sessionmaker, notificaciones: NotificacionesConsola) -> Generator[TestClient, None, None]:
    def db_prueba() -> Generator[Session, None, None]:
        db = sesion()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = db_prueba
    app.dependency_overrides[get_notificaciones] = lambda: notificaciones
    yield TestClient(app)
    app.dependency_overrides.clear()


# ---------- Ayudas ----------

def datos_usuario(**cambios) -> dict:
    datos = {
        "tipoDocumento": "CC",
        "numeroDocumento": "1094000111",
        "nombres": "Ana",
        "apellidos": "Pérez",
        "correo": "ana@correo.com",
        "telefono": "3001234567",
        "contrasena": CONTRASENA,
    }
    datos.update(cambios)
    return datos


def registrar(client: TestClient, **cambios):
    return client.post(f"{API}/usuarios", json=datos_usuario(**cambios))


def login(client: TestClient, correo: str = "ana@correo.com", contrasena: str = CONTRASENA):
    return client.post(f"{API}/auth/login", json={"correo": correo, "contrasena": contrasena})


def cabecera(client: TestClient, correo: str = "ana@correo.com", contrasena: str = CONTRASENA) -> dict:
    respuesta = login(client, correo, contrasena)
    assert respuesta.status_code == 200, respuesta.text
    return {"Authorization": f"Bearer {respuesta.json()['accessToken']}"}


def cambiar_en_bd(sesion: sessionmaker, correo: str, **campos) -> None:
    with sesion() as db:
        usuario = db.scalar(select(Usuario).where(Usuario.correo == correo))
        for campo, valor in campos.items():
            setattr(usuario, campo, valor)
        db.commit()


def crear_admin(client: TestClient, sesion: sessionmaker) -> dict:
    registrar(client, correo="admin@correo.com", numeroDocumento="9990001")
    cambiar_en_bd(sesion, "admin@correo.com", rol=Rol.ADMINISTRADOR)
    return cabecera(client, "admin@correo.com")


def token_del_correo(notificaciones: NotificacionesConsola) -> str:
    _, _, cuerpo = notificaciones.enviados[-1]
    return re.search(r"token=([\w-]+)", cuerpo).group(1)


# ---------- Seguridad (unidad) ----------

def test_hash_de_contrasena_no_guarda_texto_plano() -> None:
    hash_ = security.contrasena_hash(CONTRASENA)
    assert CONTRASENA not in hash_
    assert hash_.startswith("$argon2")
    assert security.verificar_contrasena(CONTRASENA, hash_)
    assert not security.verificar_contrasena("Otra1234", hash_)
    assert not security.verificar_contrasena(CONTRASENA, "hash-corrupto")


def test_sin_secret_key_falla_con_mensaje_claro(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "secret_key", "")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        security.crear_token_acceso(1, "CLIENTE")


# ---------- Registro ----------

def test_registrar_usuario(client: TestClient, sesion: sessionmaker) -> None:
    r = registrar(client)
    assert r.status_code == 201, r.text
    cuerpo = r.json()
    assert cuerpo["idUsuario"] > 0
    assert cuerpo["rol"] == "CLIENTE"
    assert cuerpo["estado"] == "ACTIVO"
    assert "contrasena" not in cuerpo and "contrasenaHash" not in cuerpo
    with sesion() as db:
        guardado = db.scalar(select(Usuario))
        assert guardado.contrasena_hash != CONTRASENA


def test_registro_ignora_rol_enviado_por_el_cliente(client: TestClient) -> None:
    r = registrar(client, rol="ADMINISTRADOR")
    assert r.status_code == 201
    assert r.json()["rol"] == "CLIENTE"


def test_correo_se_guarda_en_minusculas(client: TestClient) -> None:
    r = registrar(client, correo="Ana@Correo.COM")
    assert r.json()["correo"] == "ana@correo.com"
    assert login(client, "ANA@correo.com").status_code == 200


def test_correo_duplicado(client: TestClient) -> None:
    registrar(client)
    r = registrar(client, correo="ANA@correo.com", numeroDocumento="222333444")
    assert r.status_code == 409
    assert "correo" in r.json()["detail"]


def test_documento_duplicado(client: TestClient) -> None:
    registrar(client)
    r = registrar(client, correo="otra@correo.com")
    assert r.status_code == 409
    assert "documento" in r.json()["detail"]


@pytest.mark.parametrize(
    "cambio",
    [
        {"contrasena": "solamenteletras"},
        {"contrasena": "12345678"},
        {"contrasena": "Ab1"},
        {"numeroDocumento": "109-400"},
        {"telefono": "300abc4567"},
        {"correo": "no-es-correo"},
        {"tipoDocumento": "LICENCIA"},
        {"nombres": "A"},
    ],
)
def test_registro_rechaza_datos_invalidos(client: TestClient, cambio: dict) -> None:
    assert registrar(client, **cambio).status_code == 422


# ---------- Inicio de sesión ----------

def test_login_y_perfil_propio(client: TestClient) -> None:
    registrar(client)
    r = login(client)
    assert r.status_code == 200
    assert r.json()["tokenType"] == "bearer"
    perfil = client.get(f"{API}/usuarios/me", headers=cabecera(client))
    assert perfil.status_code == 200
    assert perfil.json()["correo"] == "ana@correo.com"


def test_login_falla_con_el_mismo_mensaje(client: TestClient) -> None:
    registrar(client)
    mala_clave = login(client, contrasena="Incorrecta1")
    no_existe = login(client, correo="nadie@correo.com")
    assert mala_clave.status_code == no_existe.status_code == 401
    assert mala_clave.json()["detail"] == no_existe.json()["detail"]


def test_login_usuario_bloqueado(client: TestClient, sesion: sessionmaker) -> None:
    registrar(client)
    cambiar_en_bd(sesion, "ana@correo.com", estado=EstadoUsuario.BLOQUEADO)
    r = login(client)
    assert r.status_code == 401
    assert "activa" in r.json()["detail"]


def test_login_formulario_para_swagger(client: TestClient) -> None:
    registrar(client)
    r = client.post(f"{API}/auth/token", data={"username": "ana@correo.com", "password": CONTRASENA})
    assert r.status_code == 200
    assert r.json()["token_type"] == "bearer"
    token = r.json()["access_token"]
    assert client.get(f"{API}/usuarios/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_rutas_protegidas_sin_token_o_con_token_falso(client: TestClient) -> None:
    assert client.get(f"{API}/usuarios/me").status_code == 401
    falso = {"Authorization": "Bearer esto.no.es-un-jwt"}
    assert client.get(f"{API}/usuarios/me", headers=falso).status_code == 401


def test_token_expirado(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    registrar(client)
    monkeypatch.setattr(settings, "minutos_token_acceso", -1)
    r = client.get(f"{API}/usuarios/me", headers=cabecera(client))
    assert r.status_code == 401


def test_token_deja_de_servir_si_el_usuario_se_bloquea(client: TestClient, sesion: sessionmaker) -> None:
    registrar(client)
    headers = cabecera(client)
    cambiar_en_bd(sesion, "ana@correo.com", estado=EstadoUsuario.BLOQUEADO)
    assert client.get(f"{API}/usuarios/me", headers=headers).status_code == 401


def test_logout(client: TestClient) -> None:
    registrar(client)
    r = client.post(f"{API}/auth/logout", headers=cabecera(client))
    assert r.status_code == 200
    assert client.post(f"{API}/auth/logout").status_code == 401


# ---------- Perfil ----------

def test_actualizar_perfil_solo_cambia_campos_permitidos(client: TestClient) -> None:
    registrar(client)
    datos = {"nombres": "Ana María", "apellidos": "Gómez", "telefono": "+57 3109998877", "correo": "hack@x.com"}
    r = client.put(f"{API}/usuarios/me/perfil", json=datos, headers=cabecera(client))
    assert r.status_code == 200
    cuerpo = r.json()
    assert cuerpo["nombres"] == "Ana María"
    assert cuerpo["telefono"] == "+57 3109998877"
    assert cuerpo["correo"] == "ana@correo.com"


def test_actualizar_perfil_valida_telefono(client: TestClient) -> None:
    registrar(client)
    datos = {"nombres": "Ana", "apellidos": "Pérez", "telefono": "tel-123456"}
    r = client.put(f"{API}/usuarios/me/perfil", json=datos, headers=cabecera(client))
    assert r.status_code == 422


# ---------- Recuperación de contraseña ----------

def test_recuperar_no_revela_si_el_correo_existe(client: TestClient, notificaciones: NotificacionesConsola) -> None:
    registrar(client)
    existe = client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    no_existe = client.post(f"{API}/auth/recuperar", json={"correo": "nadie@correo.com"})
    assert existe.status_code == no_existe.status_code == 202
    assert existe.json() == no_existe.json()
    assert "token" not in existe.text.lower()
    assert len(notificaciones.enviados) == 1
    assert notificaciones.enviados[0][0] == "ana@correo.com"


def test_restablecer_contrasena_flujo_completo(client: TestClient, notificaciones: NotificacionesConsola) -> None:
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    token = token_del_correo(notificaciones)

    r = client.post(f"{API}/auth/restablecer", json={"token": token, "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 200
    assert login(client, contrasena=CONTRASENA).status_code == 401
    assert login(client, contrasena="Nueva5678").status_code == 200

    # El token es de un solo uso
    otra_vez = client.post(f"{API}/auth/restablecer", json={"token": token, "nuevaContrasena": "Otra9999"})
    assert otra_vez.status_code == 400


def test_solo_vale_el_ultimo_token_de_recuperacion(client: TestClient, notificaciones: NotificacionesConsola) -> None:
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    primero = token_del_correo(notificaciones)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    segundo = token_del_correo(notificaciones)

    viejo = client.post(f"{API}/auth/restablecer", json={"token": primero, "nuevaContrasena": "Nueva5678"})
    assert viejo.status_code == 400
    nuevo = client.post(f"{API}/auth/restablecer", json={"token": segundo, "nuevaContrasena": "Nueva5678"})
    assert nuevo.status_code == 200


def test_token_de_recuperacion_expirado(
    client: TestClient, sesion: sessionmaker, notificaciones: NotificacionesConsola
) -> None:
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    token = token_del_correo(notificaciones)
    with sesion() as db:
        registro = db.scalar(select(TokenRecuperacion))
        registro.fecha_expiracion = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    r = client.post(f"{API}/auth/restablecer", json={"token": token, "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 400


def test_restablecer_con_token_inventado(client: TestClient) -> None:
    r = client.post(f"{API}/auth/restablecer", json={"token": "x" * 40, "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 400


def test_restablecer_exige_contrasena_segura(client: TestClient, notificaciones: NotificacionesConsola) -> None:
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    token = token_del_correo(notificaciones)
    r = client.post(f"{API}/auth/restablecer", json={"token": token, "nuevaContrasena": "sololetras"})
    assert r.status_code == 422


def test_usuario_bloqueado_no_recibe_correo_de_recuperacion(
    client: TestClient, sesion: sessionmaker, notificaciones: NotificacionesConsola
) -> None:
    registrar(client)
    cambiar_en_bd(sesion, "ana@correo.com", estado=EstadoUsuario.BLOQUEADO)
    r = client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    assert r.status_code == 202
    assert notificaciones.enviados == []


# ---------- Administración ----------

def test_cliente_no_puede_listar_usuarios(client: TestClient) -> None:
    registrar(client)
    assert client.get(f"{API}/usuarios", headers=cabecera(client)).status_code == 403


def test_admin_lista_usuarios(client: TestClient, sesion: sessionmaker) -> None:
    registrar(client)
    headers = crear_admin(client, sesion)
    r = client.get(f"{API}/usuarios", headers=headers)
    assert r.status_code == 200
    assert {u["correo"] for u in r.json()} == {"ana@correo.com", "admin@correo.com"}


def test_admin_bloquea_usuario(client: TestClient, sesion: sessionmaker) -> None:
    id_ana = registrar(client).json()["idUsuario"]
    headers = crear_admin(client, sesion)
    r = client.patch(f"{API}/usuarios/{id_ana}/estado", json={"estado": "BLOQUEADO"}, headers=headers)
    assert r.status_code == 200
    assert r.json()["estado"] == "BLOQUEADO"
    assert login(client).status_code == 401


def test_admin_no_puede_cambiar_su_propio_estado(client: TestClient, sesion: sessionmaker) -> None:
    headers = crear_admin(client, sesion)
    id_admin = client.get(f"{API}/usuarios/me", headers=headers).json()["idUsuario"]
    r = client.patch(f"{API}/usuarios/{id_admin}/estado", json={"estado": "INACTIVO"}, headers=headers)
    assert r.status_code == 400


def test_cambiar_estado_de_usuario_inexistente(client: TestClient, sesion: sessionmaker) -> None:
    headers = crear_admin(client, sesion)
    r = client.patch(f"{API}/usuarios/9999/estado", json={"estado": "INACTIVO"}, headers=headers)
    assert r.status_code == 404
