"""Pruebas del dominio Pagos y de la pasarela simulada.

Usan una base SQLite en memoria (no tocan dev.db), una pasarela falsa
controlable y un "Ventas" falso (``ComprasFalsas``) con las compras de prueba,
todo inyectado con ``app.dependency_overrides``.

Los usuarios y tokens son reales: así se prueba de verdad que cada cliente
solo ve sus pagos (IDOR) y que sin sesión no se puede pagar.
"""

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401 - registra los modelos
from app.core.config import settings
from app.core.security import crear_token_acceso
from app.enums import EstadoPago, MetodoPago, Rol, TipoDocumento
from app.externos.notificaciones import NotificacionesConsola
from app.externos.pasarela_pago import PasarelaPago, PasarelaSimulada, RespuestaPasarela, get_pasarela
from app.main import app
from app.models.identidad import Usuario
from app.models.pagos import Pago
from app.services import pagos as servicio
from app.services.pagos import CompraPorPagar, ComprasNoDisponibles, ReglaNegocioError, get_consulta_compras

URL = "/api/v1/pagos"


class PasarelaFalsa(PasarelaPago):
    """Pasarela de prueba: se le dice si aprueba o rechaza cobros y reembolsos.

    Como una pasarela real, recuerda cada operación por su referencia interna
    (clave de idempotencia) y la puede consultar después.
    """

    def __init__(self) -> None:
        self.aprobar_cobros = True
        self.aprobar_reembolsos = True
        self.fallar_conexion = False  # no responde (timeout), sin saber si cobró
        self.cobrar_y_no_responder = False  # cobra, pero la respuesta se pierde
        self.cobros: list[Decimal] = []
        self.reembolsos: list[tuple[str, Decimal]] = []
        self.operaciones: dict[str, RespuestaPasarela] = {}
        self._n = 0

    def _ref(self, prefijo: str) -> str:
        self._n += 1
        return f"{prefijo}-{self._n}"

    def cobrar(self, valor, metodo, referencia_interna):
        if referencia_interna in self.operaciones:
            return self.operaciones[referencia_interna]
        if self.fallar_conexion:
            raise ConnectionError("pasarela caída")
        self.cobros.append(valor)
        if not self.aprobar_cobros:
            respuesta = RespuestaPasarela(aprobada=False, motivo_rechazo="Tarjeta rechazada")
        else:
            respuesta = RespuestaPasarela(aprobada=True, referencia=self._ref("TX"), codigo_autorizacion="AUT123")
        self.operaciones[referencia_interna] = respuesta
        if self.cobrar_y_no_responder:
            raise TimeoutError("la respuesta no llegó")
        return respuesta

    def reembolsar(self, referencia_pago, valor, referencia_interna):
        if referencia_interna in self.operaciones:
            return self.operaciones[referencia_interna]
        if self.fallar_conexion:
            raise ConnectionError("pasarela caída")
        self.reembolsos.append((referencia_interna, valor))
        if not self.aprobar_reembolsos:
            respuesta = RespuestaPasarela(aprobada=False, motivo_rechazo="Cuenta destino inválida")
        else:
            respuesta = RespuestaPasarela(aprobada=True, referencia=self._ref("RMB"))
        self.operaciones[referencia_interna] = respuesta
        return respuesta

    def consultar_transaccion(self, referencia_interna):
        return self.operaciones.get(referencia_interna)


class ComprasFalsas:
    """Hace de dominio Ventas: compras guardadas en un dict (las pruebas de
    Ventas de verdad están en test_ventas.py)."""

    def __init__(self) -> None:
        self.compras: dict[int, CompraPorPagar] = {}
        self.confirmadas: list[int] = []
        self.avisadas: list[int] = []

    def agregar(self, id_compra: int, id_usuario: int, total: str = "95000", pendiente: bool = True) -> None:
        self.compras[id_compra] = CompraPorPagar(id_compra, id_usuario, Decimal(total), pendiente)

    def obtener_compra(self, db, id_compra):
        return self.compras.get(id_compra)

    def confirmar_compra(self, db, id_compra, valor_pagado):
        compra = self.compras.get(id_compra)
        if compra is None or not compra.pendiente_de_pago:
            return False
        self.confirmadas.append(id_compra)
        return True

    def despues_de_confirmar(self, db, id_compra):
        self.avisadas.append(id_compra)


# ------------------------------------------------------------------ fixtures
@pytest.fixture
def pasarela() -> PasarelaFalsa:
    return PasarelaFalsa()


@pytest.fixture
def ventas() -> ComprasFalsas:
    return ComprasFalsas()


@pytest.fixture
def client(cliente_bd, pasarela, ventas) -> TestClient:
    app.dependency_overrides[get_pasarela] = lambda: pasarela
    app.dependency_overrides[get_consulta_compras] = lambda: ventas
    return cliente_bd


def _crear_usuario(sesion: sessionmaker, documento: str, rol: Rol = Rol.CLIENTE) -> dict[str, str]:
    """Crea el usuario en la base y devuelve los headers con su token."""
    with sesion() as db:
        usuario = Usuario(
            tipo_documento=TipoDocumento.CC,
            numero_documento=documento,
            nombres="Ana",
            apellidos="Pérez",
            correo=f"{documento}@correo.com",
            telefono="3001234567",
            contrasena_hash="no-se-usa",
            rol=rol,
        )
        db.add(usuario)
        db.commit()
        token = crear_token_acceso(usuario.id_usuario, rol.value)
    return {"Authorization": f"Bearer {token}"}


ID_ANA, ID_BETO = 1, 2  # ids que reciben en la base (se crean en este orden)


@pytest.fixture
def ana(sesion) -> dict[str, str]:
    return _crear_usuario(sesion, "1001")


@pytest.fixture
def beto(sesion, ana) -> dict[str, str]:
    return _crear_usuario(sesion, "1002")


@pytest.fixture
def admin(sesion, beto) -> dict[str, str]:
    return _crear_usuario(sesion, "1003", Rol.ADMINISTRADOR)


def _envejecer_pagos(sesion: sessionmaker, minutos: int) -> None:
    from datetime import timedelta

    from app.models.pagos import Reembolso

    with sesion() as db:
        for pago in db.query(Pago):
            pago.fecha_hora = pago.fecha_hora - timedelta(minutes=minutos)
        for reembolso in db.query(Reembolso):
            reembolso.fecha_solicitud = reembolso.fecha_solicitud - timedelta(minutes=minutos)
        db.commit()


def pagar(client: TestClient, headers: dict, id_compra: int = 1, metodo: str = "PSE"):
    return client.post(URL, json={"idCompra": id_compra, "metodo": metodo}, headers=headers)


def reembolsar(sesion: sessionmaker, pasarela, id_pago: int, id_cancelacion: int, valor: str):
    """Así lo llamará Ventas al cancelar: función interna, no endpoint."""
    with sesion() as db:
        return servicio.solicitar_reembolso(db, pasarela, id_pago, id_cancelacion, Decimal(valor))


# ----------------------------------------------------------------- pagos
def test_pago_aprobado_responde_camelcase(client, ana, ventas):
    ventas.agregar(1, ID_ANA, "95000")
    r = pagar(client, ana)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["estado"] == "APROBADO"
    assert body["idCompra"] == 1
    assert body["valor"] == 95000
    assert body["referenciaPasarela"] == "TX-1"
    assert body["codigoAutorizacion"] == "AUT123"
    assert body["reembolsos"] == []
    assert "id_pago" not in body
    assert body["fechaHora"].endswith("Z")  # UTC con zona, igual que Operación


def test_el_valor_sale_de_la_compra_no_del_cliente(client, ana, ventas, pasarela):
    ventas.agregar(1, ID_ANA, "95000")
    # Si el cliente intenta mandar su propio valor, se rechaza (no se ignora en silencio).
    r = client.post(URL, json={"idCompra": 1, "metodo": "PSE", "valor": 0.01}, headers=ana)
    assert r.status_code == 422
    assert pasarela.cobros == []

    assert pagar(client, ana).json()["valor"] == 95000
    assert pasarela.cobros == [Decimal("95000")]


def test_sin_sesion_no_se_puede_pagar_ni_consultar(client):
    assert pagar(client, {}).status_code == 401
    assert client.get(URL, params={"idCompra": 1}).status_code == 401
    assert client.get(f"{URL}/1").status_code == 401
    assert client.get(f"{URL}/reembolsos/1").status_code == 401
    assert client.post(f"{URL}/reembolsos/1/reintentar").status_code == 401
    assert client.post(f"{URL}/1/conciliar").status_code == 401
    assert client.post(f"{URL}/reembolsos/1/conciliar").status_code == 401


def test_no_se_paga_la_compra_de_otro_ni_una_inexistente(client, ana, beto, ventas, pasarela):
    ventas.agregar(1, ID_ANA)
    assert pagar(client, beto, id_compra=1).status_code == 404  # es de Ana
    assert pagar(client, ana, id_compra=99).status_code == 404  # no existe
    assert pasarela.cobros == []


def test_no_se_paga_una_compra_que_no_esta_pendiente(client, ana, ventas):
    ventas.agregar(1, ID_ANA, pendiente=False)
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "no se puede pagar" in r.json()["detail"]


def test_sin_dominio_ventas_responde_503(client, ana):
    # Lo que pasa si main.py no conectara Ventas: no se cobra nada.
    app.dependency_overrides[get_consulta_compras] = ComprasNoDisponibles
    r = pagar(client, ana)
    assert r.status_code == 503
    assert "Ventas" in r.json()["detail"]


def test_pago_rechazado_guarda_motivo_y_permite_reintentar(client, ana, ventas, pasarela):
    ventas.agregar(1, ID_ANA)
    pasarela.aprobar_cobros = False
    r1 = pagar(client, ana)
    assert r1.status_code == 201
    assert r1.json()["estado"] == "RECHAZADO"
    assert r1.json()["motivoRechazo"] == "Tarjeta rechazada"

    pasarela.aprobar_cobros = True
    r2 = pagar(client, ana)
    assert r2.json()["estado"] == "APROBADO"

    intentos = client.get(URL, params={"idCompra": 1}, headers=ana).json()
    assert [p["estado"] for p in intentos] == ["RECHAZADO", "APROBADO"]


def test_pasarela_caida_deja_el_pago_pendiente_y_no_se_cobra_dos_veces(client, ana, admin, ventas, pasarela, sesion):
    """C3: un timeout NO es un rechazo. Si se marcara RECHAZADO, el cliente
    volvería a pagar y quedaría cobrado dos veces."""
    ventas.agregar(1, ID_ANA)
    pasarela.cobrar_y_no_responder = True  # la pasarela sí cobró
    r = pagar(client, ana)
    assert r.status_code == 503
    assert "verificación" in r.json()["detail"]
    with sesion() as db:
        assert db.query(Pago).one().estado == EstadoPago.PENDIENTE

    # El cliente vuelve a intentar: no se le cobra otra vez.
    pasarela.cobrar_y_no_responder = False
    assert pagar(client, ana).status_code == 409
    assert pasarela.cobros == [Decimal("95000")]

    # El administrador concilia (después de 5 minutos) y queda APROBADO.
    url = f"{URL}/1/conciliar"
    assert client.post(url, headers=ana).status_code == 403
    assert client.post(url, headers=admin).status_code == 409  # todavía puede estar en curso
    _envejecer_pagos(sesion, minutos=6)
    r = client.post(url, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "APROBADO"
    assert ventas.confirmadas == [1] and ventas.avisadas == [1]
    assert client.post(url, headers=admin).status_code == 409  # ya no está PENDIENTE


def test_conciliar_un_cobro_que_nunca_llego(client, ana, admin, ventas, pasarela, sesion):
    ventas.agregar(1, ID_ANA)
    pasarela.fallar_conexion = True  # no llegó a la pasarela
    assert pagar(client, ana).status_code == 503
    pasarela.fallar_conexion = False
    _envejecer_pagos(sesion, minutos=6)
    r = client.post(f"{URL}/1/conciliar", headers=admin)
    assert r.json()["estado"] == "RECHAZADO"
    assert pagar(client, ana).json()["estado"] == "APROBADO"  # ahora sí puede volver a pagar


def test_aprobado_para_una_compra_que_ya_no_vale_se_devuelve(client, ana, ventas, pasarela, sesion, monkeypatch):
    """C4: si la compra venció mientras la pasarela cobraba, no se responde
    APROBADO sin tiquetes: se devuelve todo y se responde 409."""
    ventas.agregar(1, ID_ANA, "95000")
    original = ventas.confirmar_compra
    monkeypatch.setattr(ventas, "confirmar_compra", lambda db, id_compra, valor: False)
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "devolvió" in r.json()["detail"]
    assert pasarela.reembolsos == [("REEMBOLSO-1-1", Decimal("95000"))]
    with sesion() as db:
        pago = db.query(Pago).one()
        assert pago.estado == EstadoPago.APROBADO
        assert pago.reembolsos[0].id_cancelacion is None
        assert pago.reembolsos[0].estado.value == "PROCESADO"
    assert original  # (la compra falsa sigue intacta)


def test_maximo_de_rechazos_por_compra(client, ana, ventas, pasarela):
    ventas.agregar(1, ID_ANA)
    pasarela.aprobar_cobros = False
    for _ in range(servicio.MAX_RECHAZOS_POR_COMPRA):
        assert pagar(client, ana).json()["estado"] == "RECHAZADO"
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "máximo de intentos" in r.json()["detail"]


def test_post_pagos_tiene_limite_por_usuario(client, ana, ventas, monkeypatch):
    monkeypatch.setattr(settings, "limitar_intentos", True)
    for _ in range(10):
        pagar(client, ana, id_compra=99)  # 404, pero cuenta
    assert pagar(client, ana, id_compra=99).status_code == 429


def test_no_se_paga_dos_veces_la_misma_compra(client, ana, ventas):
    ventas.agregar(1, ID_ANA)
    assert pagar(client, ana).status_code == 201
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "ya tiene un pago aprobado o en proceso" in r.json()["detail"]


def test_un_pago_en_proceso_bloquea_otro_cobro(client, ana, ventas, sesion, pasarela):
    """Simula la carrera: otro cobro de la misma compra ya está PENDIENTE en la pasarela."""
    ventas.agregar(1, ID_ANA)
    with sesion() as db:
        db.add(Pago(id_compra=1, id_usuario=ID_ANA, valor=Decimal("95000"), metodo=MetodoPago.PSE))
        db.commit()
    assert pagar(client, ana).status_code == 409
    assert pasarela.cobros == []  # no se llamó a la pasarela


def test_la_base_impide_dos_pagos_activos_de_la_misma_compra(sesion):
    """Índice único parcial: protege aunque dos peticiones pasen la validación a la vez."""
    with sesion() as db:
        db.add(Pago(id_compra=5, valor=Decimal("10"), metodo=MetodoPago.PSE, estado=EstadoPago.RECHAZADO))
        db.add(Pago(id_compra=5, valor=Decimal("10"), metodo=MetodoPago.PSE, estado=EstadoPago.APROBADO))
        db.commit()  # un rechazado + un aprobado: permitido
        db.add(Pago(id_compra=5, valor=Decimal("10"), metodo=MetodoPago.PSE, estado=EstadoPago.PENDIENTE))
        with pytest.raises(IntegrityError):
            db.commit()


@pytest.mark.parametrize("valor", ["0", "-10"])
def test_la_base_rechaza_valores_no_positivos(sesion, valor):
    with sesion() as db:
        db.add(Pago(id_compra=1, valor=Decimal(valor), metodo=MetodoPago.PSE))
        with pytest.raises(IntegrityError):
            db.commit()


@pytest.mark.parametrize(
    "payload",
    [
        {"idCompra": 1, "metodo": "EFECTIVO"},
        {"idCompra": 0, "metodo": "PSE"},
        {"idCompra": 1},
    ],
)
def test_validaciones_de_entrada(client, ana, payload):
    assert client.post(URL, json=payload, headers=ana).status_code == 422


def test_pago_inexistente_404(client, ana):
    assert client.get(f"{URL}/999", headers=ana).status_code == 404


# ------------------------------------------------- IDOR: cada quien lo suyo
def test_cliente_no_ve_pagos_ni_reembolsos_ajenos(client, ana, beto, admin, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA)
    id_pago = pagar(client, ana).json()["idPago"]
    reembolso = reembolsar(sesion, pasarela, id_pago, 10, "1000")

    # Beto cambia el id en la URL: 404, como si no existiera.
    assert client.get(f"{URL}/{id_pago}", headers=beto).status_code == 404
    assert client.get(URL, params={"idCompra": 1}, headers=beto).json() == []
    assert client.get(f"{URL}/reembolsos/{reembolso.id_reembolso}", headers=beto).status_code == 404

    # La dueña y el administrador sí lo ven.
    assert client.get(f"{URL}/{id_pago}", headers=ana).status_code == 200
    assert client.get(f"{URL}/reembolsos/{reembolso.id_reembolso}", headers=ana).status_code == 200
    assert client.get(f"{URL}/{id_pago}", headers=admin).status_code == 200
    assert len(client.get(URL, params={"idCompra": 1}, headers=admin).json()) == 1


def test_pedir_reembolsos_no_es_un_endpoint_publico(client, ana, ventas):
    ventas.agregar(1, ID_ANA)
    id_pago = pagar(client, ana).json()["idPago"]
    r = client.post(f"{URL}/{id_pago}/reembolsos", json={"idCancelacion": 1, "valor": 1000}, headers=ana)
    assert r.status_code in (404, 405)


# ------------------------------------------------------------ reembolsos
def test_reembolso_procesado(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA)
    id_pago = pagar(client, ana).json()["idPago"]
    reembolso = reembolsar(sesion, pasarela, id_pago, 10, "47500")
    assert reembolso.estado.value == "PROCESADO"
    assert reembolso.referencia_pasarela.startswith("RMB")
    assert reembolso.fecha_procesado is not None

    pago = client.get(f"{URL}/{id_pago}", headers=ana).json()
    assert len(pago["reembolsos"]) == 1
    assert pago["reembolsos"][0]["valor"] == 47500


def test_reembolso_no_supera_lo_pagado(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA, "100000")
    id_pago = pagar(client, ana).json()["idPago"]
    reembolsar(sesion, pasarela, id_pago, 1, "60000")
    with pytest.raises(ReglaNegocioError, match="saldo reembolsable"):
        reembolsar(sesion, pasarela, id_pago, 2, "50000")
    assert reembolsar(sesion, pasarela, id_pago, 3, "40000").estado.value == "PROCESADO"


def test_una_cancelacion_un_solo_reembolso(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA)
    id_pago = pagar(client, ana).json()["idPago"]
    reembolsar(sesion, pasarela, id_pago, 7, "1000")
    with pytest.raises(ReglaNegocioError):
        reembolsar(sesion, pasarela, id_pago, 7, "1000")


def test_no_se_reembolsa_un_pago_rechazado(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA)
    pasarela.aprobar_cobros = False
    id_pago = pagar(client, ana).json()["idPago"]
    with pytest.raises(ReglaNegocioError):
        reembolsar(sesion, pasarela, id_pago, 1, "1000")


def test_reembolso_fallido_se_reintenta_solo_por_admin(client, ana, admin, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA, "100000")
    id_pago = pagar(client, ana).json()["idPago"]
    pasarela.aprobar_reembolsos = False
    fallido = reembolsar(sesion, pasarela, id_pago, 1, "100000")
    assert fallido.estado.value == "FALLIDO"
    assert fallido.motivo_fallo == "Cuenta destino inválida"

    pasarela.aprobar_reembolsos = True
    url = f"{URL}/reembolsos/{fallido.id_reembolso}/reintentar"
    assert client.post(url, headers=ana).status_code == 403  # el cliente no puede
    r = client.post(url, headers=admin)
    assert r.status_code == 200
    assert r.json()["estado"] == "PROCESADO"
    # ya procesado: no se puede reintentar otra vez
    assert client.post(url, headers=admin).status_code == 409
    # El reintento usó otra referencia interna (el primer intento fue rechazado).
    assert [ref for ref, _ in pasarela.reembolsos] == ["REEMBOLSO-1-1", "REEMBOLSO-1-2"]


def test_reembolso_sin_respuesta_queda_pendiente_y_se_concilia(client, ana, admin, ventas, sesion, pasarela):
    """C3: un timeout en el reembolso no lo marca FALLIDO (si no, el reintento
    devolvería el dinero dos veces)."""
    ventas.agregar(1, ID_ANA, "100000")
    id_pago = pagar(client, ana).json()["idPago"]
    pasarela.fallar_conexion = True
    pendiente = reembolsar(sesion, pasarela, id_pago, 1, "50000")
    assert pendiente.estado.value == "PENDIENTE"
    # Mientras tanto sigue apartando el saldo.
    with pytest.raises(ReglaNegocioError, match="saldo reembolsable"):
        reembolsar(sesion, pasarela, id_pago, 2, "60000")

    pasarela.fallar_conexion = False
    url = f"{URL}/reembolsos/{pendiente.id_reembolso}/conciliar"
    assert client.post(f"{URL}/reembolsos/{pendiente.id_reembolso}/reintentar", headers=admin).status_code == 409
    _envejecer_pagos(sesion, minutos=6)
    r = client.post(url, headers=admin)
    # Nunca le llegó a la pasarela: FALLIDO, y ya se puede reintentar.
    assert r.json()["estado"] == "FALLIDO"
    r = client.post(f"{URL}/reembolsos/{pendiente.id_reembolso}/reintentar", headers=admin)
    assert r.json()["estado"] == "PROCESADO"
    assert len(pasarela.reembolsos) == 1  # se devolvió una sola vez


def test_la_pasarela_no_reembolsa_dos_veces_la_misma_referencia(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA, "100000")
    id_pago = pagar(client, ana).json()["idPago"]
    primero = reembolsar(sesion, pasarela, id_pago, 1, "50000")
    repetido = pasarela.reembolsar("TX-1", Decimal("50000"), servicio.referencia_de_reembolso(primero))
    assert repetido.referencia == primero.referencia_pasarela
    assert len(pasarela.reembolsos) == 1


def test_reembolso_de_pago_inexistente(sesion, pasarela):
    with pytest.raises(servicio.NoEncontradoError):
        reembolsar(sesion, pasarela, 999, 1, "1000")


# ------------------------------------------------------------- externos
def test_pasarela_simulada_aprueba_y_rechaza_por_limite():
    p = PasarelaSimulada(limite_aprobacion=Decimal("1000"))
    ok = p.cobrar(Decimal("999"), MetodoPago.PSE, "PAGO-1")
    assert ok.aprobada and ok.referencia.startswith("SIM-")
    assert p.consultar_transaccion("PAGO-1").aprobada
    assert p.consultar_transaccion("PAGO-77") is None
    assert p.cobrar(Decimal("999"), MetodoPago.PSE, "PAGO-1").referencia == ok.referencia  # idempotente
    malo = p.cobrar(Decimal("1001"), MetodoPago.PSE, "PAGO-2")
    assert not malo.aprobada and malo.motivo_rechazo == "Fondos insuficientes"


def test_pasarela_simulada_bloqueada_fuera_de_desarrollo(monkeypatch, client, ana, ventas):
    del app.dependency_overrides[get_pasarela]  # la dependencia real
    monkeypatch.setattr(settings, "entorno", "produccion")
    ventas.agregar(1, ID_ANA)
    r = pagar(client, ana)
    assert r.status_code == 503
    assert "pasarela" in r.json()["detail"]


def test_notificaciones_consola_registra_envios():
    n = NotificacionesConsola()
    n.enviar_tiquetes("cliente@correo.com", 5, ["T-1", "T-2"])
    assert n.enviados[0][0] == "cliente@correo.com"
    assert "T-1, T-2" in n.enviados[0][2]


def test_reintentar_reembolso_reinicia_ventana_y_protege_intentos(client, ana, admin, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA, "100000")
    id_pago = pagar(client, ana).json()["idPago"]
    pasarela.aprobar_reembolsos = False
    fallido = reembolsar(sesion, pasarela, id_pago, 1, "50000")
    _envejecer_pagos(sesion, minutos=10)

    # Reintentar reinicia fecha_solicitud: si la pasarela se cae queda PENDIENTE con intentos=2 y no es conciliable ya.
    pasarela.aprobar_reembolsos = True
    pasarela.fallar_conexion = True
    r = client.post(f"{URL}/reembolsos/{fallido.id_reembolso}/reintentar", headers=admin)
    assert r.status_code == 200
    assert r.json()["estado"] == "PENDIENTE"
    assert client.post(f"{URL}/reembolsos/{fallido.id_reembolso}/conciliar", headers=admin).status_code == 409

    # Una respuesta tardía del intento 1 NO puede pisar el intento 2 en curso.
    pasarela.fallar_conexion = False
    with sesion() as db:
        resultado = servicio._reembolsar_y_guardar(
            db, pasarela, fallido.id_reembolso, "TX-1", Decimal("50000"), "REEMBOLSO-1-1", intento_esperado=1
        )
        assert resultado.estado.value == "PENDIENTE"
        assert resultado.intentos == 2


def test_cobro_tardio_cuando_conciliacion_ya_rechazo_el_pago(client, ana, ventas, sesion, pasarela):
    ventas.agregar(1, ID_ANA, "95000")
    original = pasarela.cobrar

    def cobrar_con_conciliacion_en_medio(valor, metodo, referencia_interna):
        resp = original(valor, metodo, referencia_interna)
        with sesion() as db:
            pago = db.query(Pago).one()
            pago.rechazar("Conciliado antes de llegar respuesta")
            db.commit()
        return resp

    pasarela.cobrar = cobrar_con_conciliacion_en_medio
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "conciliado como rechazado" in r.json()["detail"]
    assert pasarela.reembolsos == [("REEMBOLSO-TARDIO-1", Decimal("95000"))]


def test_devolucion_completa_fallida_informa_verificacion(client, ana, ventas, pasarela, monkeypatch):
    ventas.agregar(1, ID_ANA, "95000")
    monkeypatch.setattr(ventas, "confirmar_compra", lambda db, id_compra, valor: False)
    pasarela.aprobar_reembolsos = False
    r = pagar(client, ana)
    assert r.status_code == 409
    assert "en proceso de verificación" in r.json()["detail"]
    assert "Se devolvió" not in r.json()["detail"]


def test_conciliar_pago_compra_invalida_persiste_reembolso_recuperable(client, ana, admin, ventas, sesion, pasarela, monkeypatch):
    from app.models.pagos import EstadoReembolso, Reembolso

    ventas.agregar(1, ID_ANA, "95000")
    pasarela.fallar_conexion = True
    assert pagar(client, ana).status_code == 503

    # Al conciliar, la pasarela sí aprobó el cobro pero la compra ya no era confirmable;
    # además el reembolso automático falla en pasarela: debe quedar persistido FALLIDO para reintentar.
    pasarela.fallar_conexion = False
    pasarela.aprobar_cobros = True
    pasarela.aprobar_reembolsos = False
    pasarela.operaciones["PAGO-1"] = RespuestaPasarela(aprobada=True, referencia="TX-CONC-1", codigo_autorizacion="AUT1")
    monkeypatch.setattr(ventas, "confirmar_compra", lambda db, id_compra, valor: False)
    _envejecer_pagos(sesion, minutos=6)

    r = client.post(f"{URL}/1/conciliar", headers=admin)
    assert r.status_code == 200
    assert r.json()["estado"] == "APROBADO"
    with sesion() as db:
        reembolso = db.query(Reembolso).one()
        assert reembolso.id_cancelacion is None
        assert reembolso.estado == EstadoReembolso.FALLIDO
        id_reembolso = reembolso.id_reembolso

    pasarela.aprobar_reembolsos = True
    retry = client.post(f"{URL}/reembolsos/{id_reembolso}/reintentar", headers=admin)
    assert retry.status_code == 200
    assert retry.json()["estado"] == "PROCESADO"


def test_conciliar_pago_cobro_tardio_persiste_reembolso_y_devuelve_409(client, ana, admin, ventas, sesion, pasarela):
    from app.models.pagos import EstadoReembolso, Reembolso

    ventas.agregar(1, ID_ANA, "95000")
    pasarela.fallar_conexion = True
    assert pagar(client, ana).status_code == 503

    pasarela.fallar_conexion = False
    original = pasarela.consultar_transaccion

    def consultar_y_rechazar_en_medio(ref):
        with sesion() as db:
            p = db.query(Pago).one()
            p.rechazar("Rechazado concurrentemente")
            db.commit()
        return RespuestaPasarela(aprobada=True, referencia="TX-LATE-99", codigo_autorizacion="AUT9")

    pasarela.consultar_transaccion = consultar_y_rechazar_en_medio
    _envejecer_pagos(sesion, minutos=6)
    pasarela.aprobar_reembolsos = False
    r = client.post(f"{URL}/1/conciliar", headers=admin)
    assert r.status_code == 409
    assert "conciliado como rechazado" in r.json()["detail"]
    with sesion() as db:
        reembolso = db.query(Reembolso).one()
        assert reembolso.estado == EstadoReembolso.FALLIDO
