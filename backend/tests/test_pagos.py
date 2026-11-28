"""Pruebas del dominio Pagos y de la pasarela simulada.

Usan una base SQLite en memoria (no tocan dev.db) y una pasarela falsa
controlable, inyectada con ``app.dependency_overrides``.
"""

from collections.abc import Generator
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - registra los modelos
from app.core.database import Base, get_db
from app.externos.notificaciones import NotificacionesConsola
from app.externos.pasarela_pago import PasarelaPago, PasarelaSimulada, RespuestaPasarela, get_pasarela
from app.main import app
from app.models.pagos import MetodoPago

URL = "/api/v1/pagos"


class PasarelaFalsa(PasarelaPago):
    """Pasarela de prueba: se le dice si aprueba o rechaza cobros y reembolsos."""

    def __init__(self) -> None:
        self.aprobar_cobros = True
        self.aprobar_reembolsos = True
        self.fallar_conexion = False
        self._n = 0

    def _ref(self, prefijo: str) -> str:
        self._n += 1
        return f"{prefijo}-{self._n}"

    def cobrar(self, valor, metodo, referencia_interna):
        if self.fallar_conexion:
            raise ConnectionError("pasarela caída")
        if not self.aprobar_cobros:
            return RespuestaPasarela(aprobada=False, motivo_rechazo="Tarjeta rechazada")
        return RespuestaPasarela(aprobada=True, referencia=self._ref("TX"), codigo_autorizacion="AUT123")

    def reembolsar(self, referencia_pago, valor):
        if not self.aprobar_reembolsos:
            return RespuestaPasarela(aprobada=False, motivo_rechazo="Cuenta destino inválida")
        return RespuestaPasarela(aprobada=True, referencia=self._ref("RMB"))

    def consultar_transaccion(self, referencia):
        return RespuestaPasarela(aprobada=True, referencia=referencia)


@pytest.fixture
def pasarela() -> PasarelaFalsa:
    return PasarelaFalsa()


@pytest.fixture
def client(pasarela: PasarelaFalsa) -> Generator[TestClient, None, None]:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    SesionPrueba = sessionmaker(bind=engine, autoflush=False)

    def db_prueba() -> Generator[Session, None, None]:
        db = SesionPrueba()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = db_prueba
    app.dependency_overrides[get_pasarela] = lambda: pasarela
    yield TestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()


def pagar(client: TestClient, id_compra: int = 1, valor: float = 95000, metodo: str = "PSE"):
    return client.post(URL, json={"idCompra": id_compra, "valor": valor, "metodo": metodo})


# ----------------------------------------------------------------- pagos


def test_pago_aprobado_responde_camelcase(client):
    r = pagar(client)
    assert r.status_code == 201
    body = r.json()
    assert body["estado"] == "APROBADO"
    assert body["idCompra"] == 1
    assert body["valor"] == 95000
    assert body["referenciaPasarela"] == "TX-1"
    assert body["codigoAutorizacion"] == "AUT123"
    assert body["reembolsos"] == []
    assert "id_pago" not in body


def test_pago_rechazado_guarda_motivo_y_permite_reintentar(client, pasarela):
    pasarela.aprobar_cobros = False
    r1 = pagar(client)
    assert r1.status_code == 201
    assert r1.json()["estado"] == "RECHAZADO"
    assert r1.json()["motivoRechazo"] == "Tarjeta rechazada"

    pasarela.aprobar_cobros = True
    r2 = pagar(client)
    assert r2.json()["estado"] == "APROBADO"

    intentos = client.get(URL, params={"idCompra": 1}).json()
    assert [p["estado"] for p in intentos] == ["RECHAZADO", "APROBADO"]


def test_pasarela_caida_se_registra_como_rechazo(client, pasarela):
    pasarela.fallar_conexion = True
    r = pagar(client)
    assert r.status_code == 201
    assert r.json()["estado"] == "RECHAZADO"
    assert "comunicación" in r.json()["motivoRechazo"]


def test_no_se_paga_dos_veces_la_misma_compra(client):
    assert pagar(client).status_code == 201
    r = pagar(client)
    assert r.status_code == 409
    assert "ya tiene un pago aprobado" in r.json()["detail"]


@pytest.mark.parametrize(
    "payload",
    [
        {"idCompra": 1, "valor": 0, "metodo": "PSE"},
        {"idCompra": 1, "valor": -10, "metodo": "PSE"},
        {"idCompra": 1, "valor": 100.123, "metodo": "PSE"},
        {"idCompra": 1, "valor": 100, "metodo": "EFECTIVO"},
        {"idCompra": 0, "valor": 100, "metodo": "PSE"},
    ],
)
def test_validaciones_de_entrada(client, payload):
    assert client.post(URL, json=payload).status_code == 422


def test_pago_inexistente_404(client):
    assert client.get(f"{URL}/999").status_code == 404


# ------------------------------------------------------------ reembolsos


def test_reembolso_procesado(client):
    id_pago = pagar(client).json()["idPago"]
    r = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 10, "valor": 47500})
    assert r.status_code == 201
    body = r.json()
    assert body["estado"] == "PROCESADO"
    assert body["referenciaPasarela"].startswith("RMB")
    assert body["fechaProcesado"] is not None

    pago = client.get(f"{URL}/{id_pago}").json()
    assert len(pago["reembolsos"]) == 1
    assert client.get(f"{URL}/reembolsos/{body['idReembolso']}").status_code == 200


def test_reembolso_no_supera_lo_pagado(client):
    id_pago = pagar(client, valor=100000).json()["idPago"]
    assert client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 1, "valor": 60000}).status_code == 201
    r = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 2, "valor": 50000})
    assert r.status_code == 409
    assert "saldo reembolsable" in r.json()["detail"]
    assert client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 3, "valor": 40000}).status_code == 201


def test_una_cancelacion_un_solo_reembolso(client):
    id_pago = pagar(client).json()["idPago"]
    assert client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 7, "valor": 1000}).status_code == 201
    r = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 7, "valor": 1000})
    assert r.status_code == 409


def test_no_se_reembolsa_un_pago_rechazado(client, pasarela):
    pasarela.aprobar_cobros = False
    id_pago = pagar(client).json()["idPago"]
    r = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 1, "valor": 1000})
    assert r.status_code == 409


def test_reembolso_fallido_no_descuenta_saldo_y_se_puede_reintentar(client, pasarela):
    id_pago = pagar(client, valor=100000).json()["idPago"]
    pasarela.aprobar_reembolsos = False
    fallido = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 1, "valor": 100000}).json()
    assert fallido["estado"] == "FALLIDO"
    assert fallido["motivoFallo"] == "Cuenta destino inválida"

    pasarela.aprobar_reembolsos = True
    r = client.post(f"{URL}/reembolsos/{fallido['idReembolso']}/reintentar")
    assert r.status_code == 200
    assert r.json()["estado"] == "PROCESADO"
    # ya procesado: no se puede reintentar otra vez
    assert client.post(f"{URL}/reembolsos/{fallido['idReembolso']}/reintentar").status_code == 409


def test_reembolso_de_pago_inexistente_404(client):
    r = client.post(f"{URL}/999/reembolsos", json={"idCancelacion": 1, "valor": 1000})
    assert r.status_code == 404


# ------------------------------------------------------------- externos


def test_pasarela_simulada_aprueba_y_rechaza_por_limite():
    p = PasarelaSimulada(limite_aprobacion=Decimal("1000"))
    ok = p.cobrar(Decimal("999"), MetodoPago.PSE, "PAGO-1")
    assert ok.aprobada and ok.referencia.startswith("SIM-")
    assert p.consultar_transaccion(ok.referencia).aprobada
    malo = p.cobrar(Decimal("1001"), MetodoPago.PSE, "PAGO-2")
    assert not malo.aprobada and malo.motivo_rechazo == "Fondos insuficientes"


def test_notificaciones_consola_registra_envios():
    n = NotificacionesConsola()
    n.enviar_tiquetes("cliente@correo.com", 5, ["T-1", "T-2"])
    assert n.enviados[0][0] == "cliente@correo.com"
    assert "T-1, T-2" in n.enviados[0][2]
