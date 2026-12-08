"""Pruebas de regresión del último reporte de seguridad (hallazgos A1, A3, A6,
A7, M1 a M4, bajos y arquitectura). Las de Pagos (C3, C4) están en
test_pagos.py y las de Ventas (C1, C2, A2 a A5) en test_ventas.py."""

import smtplib
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.exceptions import ServicioNoDisponibleError
from app.core.security import _clave_secreta
from app.externos import notificaciones as modulo_notificaciones
from app.models.operacion import Viaje
from app.models.ventas import Cancelacion, Tiquete
from app.services import operacion as servicio_operacion
from tests.test_identidad import (  # noqa: F401 - fixtures compartidas
    API,
    cabecera,
    client,
    crear_admin,
    login,
    notificaciones,
    registrar,
    token_del_correo,
)
from tests.test_operacion import crear_bus, crear_ciudad, crear_conductor, crear_ruta, programar, salida

OP = f"{API}/operacion"


@pytest.fixture
def admin_op(cliente_bd):
    """Cliente de Operación con un administrador simulado (como test_operacion.py)."""
    from app.core.dependencies import UsuarioAutenticado, requiere_admin, usuario_opcional
    from app.enums import Rol
    from app.main import app

    admin = UsuarioAutenticado(id_usuario=1, rol=Rol.ADMINISTRADOR)
    app.dependency_overrides[requiere_admin] = lambda: admin
    app.dependency_overrides[usuario_opcional] = lambda: admin
    return cliente_bd


# ------------------------------------------------------------ JWT y login
def test_jwt_sin_exp_o_sin_version_no_sirve(client: TestClient) -> None:
    """M1: un token firmado pero sin "exp" duraba para siempre."""
    registrar(client)
    for falta in ("exp", "ver"):
        datos = {"sub": "1", "rol": "CLIENTE", "ver": 0, "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
        del datos[falta]
        token = jwt.encode(datos, _clave_secreta(), algorithm="HS256")
        r = client.get(f"{API}/usuarios/me", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 401, falta


def test_login_con_correo_inexistente_hace_el_mismo_trabajo(client: TestClient, monkeypatch) -> None:
    """M1: sin Argon2 para correos inexistentes, el tiempo de respuesta delataba
    qué correos están registrados."""
    from app.services import identidad

    llamadas = []
    monkeypatch.setattr(identidad, "gastar_tiempo_como_verificacion", lambda c: llamadas.append(c))
    assert login(client, correo="nadie@correo.com").status_code == 401
    assert len(llamadas) == 1


def test_bloqueo_de_login_no_deja_por_fuera_al_dueno(client: TestClient, notificaciones, monkeypatch) -> None:
    """A7: tras 5 fallos se bloquea esa IP para ese correo, y restablecer la
    contraseña lo levanta."""
    monkeypatch.setattr(settings, "limitar_intentos", True)
    registrar(client)
    for _ in range(5):
        login(client, contrasena="mala-123456")
    assert login(client).status_code == 429
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    r = client.post(f"{API}/auth/restablecer", json={"token": token_del_correo(notificaciones), "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 200
    assert login(client, contrasena="Nueva5678").status_code == 200


def test_usuario_bloqueado_no_restablece_y_pierde_sus_enlaces(client: TestClient, sesion, notificaciones) -> None:
    """A7: el enlace pedido antes del bloqueo deja de servir, y uno bloqueado
    no puede reactivarse cambiando la contraseña."""
    registrar(client)
    admin = crear_admin(client, sesion)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    token = token_del_correo(notificaciones)
    sesion_ana = cabecera(client)
    assert client.patch(f"{API}/usuarios/1/estado", json={"estado": "BLOQUEADO"}, headers=admin).status_code == 200
    assert client.get(f"{API}/usuarios/me", headers=sesion_ana).status_code == 401  # sus tokens murieron
    r = client.post(f"{API}/auth/restablecer", json={"token": token, "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 400


def test_formulario_de_login_tiene_limites_de_largo(client: TestClient) -> None:
    """A6: /auth/token aceptaba textos de cualquier tamaño (Argon2 con 1 MB)."""
    r = client.post(f"{API}/auth/token", data={"username": "a" * 300 + "@x.co", "password": "x"})
    assert r.status_code == 422
    r = client.post(f"{API}/auth/token", data={"username": "ana@correo.com", "password": "x" * 200})
    assert r.status_code == 422


def test_restablecer_rechaza_token_gigante(client: TestClient) -> None:
    r = client.post(f"{API}/auth/restablecer", json={"token": "x" * 300, "nuevaContrasena": "Nueva5678"})
    assert r.status_code == 422


def test_listado_de_usuarios_paginado(client: TestClient, sesion) -> None:
    admin = crear_admin(client, sesion)
    registrar(client)
    r = client.get(f"{API}/usuarios", params={"limite": 1}, headers=admin)
    assert r.status_code == 200 and len(r.json()) == 1
    assert client.get(f"{API}/usuarios", params={"limite": 500}, headers=admin).status_code == 422


@pytest.mark.parametrize("cambio", [{"nombres": "  A  "}, {"telefono": "       "}])
def test_nombres_y_telefono_de_puros_espacios(client: TestClient, cambio) -> None:
    """M3: "  A  " o un teléfono de solo espacios pasaban la validación."""
    assert registrar(client, **cambio).status_code == 422


# ------------------------------------------------------------ correo
def test_smtp_verifica_el_certificado(monkeypatch) -> None:
    """A1: ``starttls()`` sin contexto cifra pero acepta cualquier certificado."""
    vistos = {}

    class SMTPFalso:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def starttls(self, context=None):
            vistos["context"] = context

        def login(self, *a):
            pass

        def send_message(self, mensaje):
            vistos["enviado"] = True
            vistos["mensaje"] = mensaje

    monkeypatch.setattr(smtplib, "SMTP", SMTPFalso)
    monkeypatch.setattr(settings, "smtp_remitente", "viajandoya24@gmail.com")
    modulo_notificaciones.NotificacionesSMTP().enviar_recuperacion(
        "a@b.co",
        "https://bus.ejemplo.com/restablecer?token=tok123",
        nombre="Ana <script>alert(1)</script>",
    )
    assert vistos["context"] is not None and vistos["context"].check_hostname
    assert vistos["enviado"]
    crudo = vistos["mensaje"].as_string()
    html_parte = vistos["mensaje"].get_body(preferencelist=("html",)).get_content()
    assert "Viajando Ya <viajandoya24@gmail.com>" in crudo
    assert "Content-ID: <logo_viajandoya>" in crudo
    assert "cid:logo_viajandoya" in html_parte
    assert "<script>" not in html_parte and "&lt;script&gt;" in html_parte


def test_enlace_de_recuperacion_usa_frontend_url(client: TestClient, notificaciones, monkeypatch) -> None:
    """A1: el enlace no llevaba dominio ("/restablecer?token=...")."""
    monkeypatch.setattr(settings, "frontend_url", "https://bus.ejemplo.com/")
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    assert "https://bus.ejemplo.com/restablecer?token=" in notificaciones.enviados[-1][2]


# --------------------------------------------------------- cabeceras y errores
def test_cabeceras_de_seguridad(client: TestClient) -> None:
    registrar(client)
    r = login(client)
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["cache-control"] == "no-store"
    assert client.get("/health").headers["x-content-type-options"] == "nosniff"


def test_id_gigante_responde_400_y_no_500(admin_op) -> None:
    """M2: un id de 25 dígitos hacía fallar la base con error 500."""
    r = admin_op.get(f"{OP}/viajes/{10**25}")
    assert r.status_code == 400


def test_fechas_absurdas(admin_op) -> None:
    ruta = crear_ruta(admin_op, crear_ciudad(admin_op), crear_ciudad(admin_op, "Cali", "Valle"))
    assert programar(admin_op, ruta, "9999-12-31T08:00:00-05:00").status_code == 422
    r = admin_op.get(f"{OP}/viajes/buscar", params={"idOrigen": 1, "idDestino": 2, "fecha": "9999-12-31"})
    assert r.status_code == 200 and r.json() == []


# ------------------------------------------------------------- Operación
def test_ciudad_sin_comodines_ni_duplicados_por_mayusculas(admin_op) -> None:
    """M3: con ILIKE, "B%" encontraba "Bogotá" y no dejaba crear otra ciudad."""
    crear_ciudad(admin_op, "Bogota", "Cundinamarca")
    assert admin_op.post(f"{OP}/ciudades", json={"nombre": "B%", "departamento": "C%"}).status_code == 201
    r = admin_op.post(f"{OP}/ciudades", json={"nombre": "BOGOTA", "departamento": "cundinamarca"})
    assert r.status_code == 409


def test_la_base_impide_ciudades_repetidas_con_otras_mayusculas(sesion) -> None:
    from app.models.operacion import Ciudad

    with sesion() as db:
        db.add_all([Ciudad(nombre="Pasto", departamento="Nariño"), Ciudad(nombre="PASTO", departamento="Nariño")])
        with pytest.raises(IntegrityError):
            db.commit()


def test_activar_una_ruta_desactivada(admin_op) -> None:
    ruta = crear_ruta(admin_op, crear_ciudad(admin_op), crear_ciudad(admin_op, "Cali", "Valle"))
    assert admin_op.post(f"{OP}/rutas/{ruta}/desactivar").json()["activa"] is False
    assert admin_op.post(f"{OP}/rutas/{ruta}/activar").json()["activa"] is True


def test_iniciar_revisa_la_licencia_otra_vez(admin_op, sesion) -> None:
    from app.models.operacion import Conductor

    ruta = crear_ruta(admin_op, crear_ciudad(admin_op), crear_ciudad(admin_op, "Cali", "Valle"))
    conductor = crear_conductor(admin_op)
    viaje = programar(admin_op, ruta, salida(dias=2), idBus=crear_bus(admin_op), idConductor=conductor).json()["idViaje"]
    with sesion() as db:  # la licencia se venció (o se corrigió en la base) después de asignarlo
        db.get(Conductor, conductor).fecha_vencimiento_licencia = date.today() - timedelta(days=1)
        db.commit()
    r = admin_op.post(f"{OP}/viajes/{viaje}/iniciar")
    assert r.status_code == 409 and "licencia" in r.json()["detail"]


def test_no_se_acorta_la_licencia_de_un_conductor_con_viajes(admin_op) -> None:
    ruta = crear_ruta(admin_op, crear_ciudad(admin_op), crear_ciudad(admin_op, "Cali", "Valle"))
    conductor = crear_conductor(admin_op)
    programar(admin_op, ruta, salida(dias=20), idConductor=conductor)
    r = admin_op.patch(f"{OP}/conductores/{conductor}", json={"fechaVencimientoLicencia": (date.today() + timedelta(days=5)).isoformat()})
    assert r.status_code == 409 and "licencia" in r.json()["detail"]


def test_horas_para_salida_redondea_hacia_abajo() -> None:
    """M2: con 23 h 59 min 59,5 s el redondeo "al par" daba 24,00 (umbral límite)."""
    ahora = datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc)
    viaje = Viaje(fecha_hora_salida=ahora + timedelta(hours=24) - timedelta(seconds=0.5))
    horas = viaje.horas_para_salida(ahora)
    assert horas == Decimal("23.99")
    assert Cancelacion.obtener_porcentaje(horas) == Decimal("50")

    viaje_casi_2h = Viaje(fecha_hora_salida=ahora + timedelta(hours=2) - timedelta(seconds=0.5))
    horas_casi_2h = viaje_casi_2h.horas_para_salida(ahora)
    assert horas_casi_2h == Decimal("1.99")
    assert Cancelacion.obtener_porcentaje(horas_casi_2h) == Decimal("0")


def test_cancelacion_de_un_viaje_que_ya_debia_salir_no_da_horas_negativas() -> None:
    tiquete = Tiquete(valor=Decimal("95000"))
    cancelacion = Cancelacion.registrar(tiquete, Decimal("-3.5"), datetime.now(timezone.utc), porcentaje=Decimal("100"))
    assert cancelacion.horas_anticipacion == 0
    assert cancelacion.valor_reembolso == Decimal("95000.00")


def test_sin_ventas_conectadas_operacion_falla_cerrado() -> None:
    """Arquitectura: antes, sin Ventas se suponía "nada vendido"."""
    with pytest.raises(ServicioNoDisponibleError):
        servicio_operacion.VentasNoConectadas().hay_sillas_vendidas(None, 1)


def test_sqlite_revisa_llaves_foraneas(sesion) -> None:
    """La conexión de pruebas también tiene PRAGMA foreign_keys=ON (listener global)."""
    with sesion() as db:
        db.add(Tiquete(id_compra=999, id_silla_viaje=999, valor=Decimal("1"), codigo="X"))
        with pytest.raises(IntegrityError):
            db.commit()


def test_listado_de_viajes_paginado(admin_op) -> None:
    ruta = crear_ruta(admin_op, crear_ciudad(admin_op), crear_ciudad(admin_op, "Cali", "Valle"))
    programar(admin_op, ruta, salida(dias=3))
    programar(admin_op, ruta, salida(dias=4))
    assert len(admin_op.get(f"{OP}/viajes", params={"limite": 1}).json()) == 1
    assert admin_op.get(f"{OP}/viajes", params={"limite": 1000}).status_code == 422


def test_normalizar_url_base_pooler_supabase() -> None:
    from app.core.config import _normalizar_url_base

    normalizada = _normalizar_url_base(
        "postgres://u:p@aws-0.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x&pgbouncer=true"
    )
    assert normalizada == "postgresql+psycopg://u:p@aws-0.pooler.supabase.com:6543/postgres?sslmode=require"
