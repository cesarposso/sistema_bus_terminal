"""Pruebas del dominio Ventas (central de tiquetes) de punta a punta.

Todo es real (usuarios con token, Operación, Pagos y Ventas conectados como en
main.py) salvo la pasarela y el correo, que son falsos para poder controlarlos.
Cada prueba usa una base SQLite en memoria nueva.

La carrera de dos clientes por la misma silla en PostgreSQL de verdad está al
final; solo corre si se define PRUEBAS_POSTGRES_URL (ver docs/VENTAS.md).
"""

import logging
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.enums import EstadoCompra, EstadoPago, EstadoSilla, EstadoTiquete, Rol
from app.externos.notificaciones import NotificacionesConsola
from app.externos.pasarela_pago import get_pasarela
from app.main import app
from app.models.pagos import Pago
from app.models.ventas import LARGO_CODIGO, Cancelacion, Compra, SillaViaje, Tiquete, generar_codigo_tiquete
from app.services import ventas as servicio
from app.services.operacion import get_ventas_de_viaje
from app.services.pagos import get_consulta_compras
from tests.test_operacion import COL, crear_bus, crear_ciudad, crear_ruta, programar
from tests.test_pagos import PasarelaFalsa, _crear_usuario

URL = "/api/v1/ventas"
URL_OPERACION = "/api/v1/operacion"
URL_PAGOS = "/api/v1/pagos"
APP = Path(__file__).resolve().parents[1] / "app"


# ------------------------------------------------------------------ fixtures
@pytest.fixture
def pasarela() -> PasarelaFalsa:
    return PasarelaFalsa()


@pytest.fixture
def correos() -> NotificacionesConsola:
    return NotificacionesConsola()


@pytest.fixture
def client(cliente_bd, sesion, pasarela, correos) -> TestClient:
    """Cliente cuya sesión por defecto es la de un ADMINISTRADOR real (para
    crear rutas, buses y viajes). Los clientes mandan su propio token."""
    app.dependency_overrides[get_pasarela] = lambda: pasarela
    app.dependency_overrides[get_consulta_compras] = lambda: servicio.ComprasDeVentas(lambda: correos)
    app.dependency_overrides[get_ventas_de_viaje] = lambda: servicio.TiquetesDeViaje(lambda: pasarela, lambda: correos)
    cliente_bd.headers.update(_crear_usuario(sesion, "9000", Rol.ADMINISTRADOR))
    return cliente_bd


@pytest.fixture
def ana(client, sesion) -> dict[str, str]:
    return _crear_usuario(sesion, "1001")


@pytest.fixture
def beto(client, sesion, ana) -> dict[str, str]:
    return _crear_usuario(sesion, "1002")


@pytest.fixture
def ruta(client) -> int:
    """Bogotá -> Medellín, $95.000."""
    return crear_ruta(client, crear_ciudad(client), crear_ciudad(client, "Medellín", "Antioquia"))


def nuevo_viaje(client, ruta: int, horas: float = 240, placa: str = "SXT123", numero: str = "101") -> int:
    """Viaje con bus de 40 sillas que sale dentro de ``horas`` horas."""
    salida = (datetime.now(COL) + timedelta(hours=horas)).replace(microsecond=0).isoformat()
    r = programar(client, ruta, salida, idBus=crear_bus(client, placa=placa, numero=numero))
    assert r.status_code == 201, r.text
    return r.json()["idViaje"]


@pytest.fixture
def viaje(client, ruta) -> int:
    return nuevo_viaje(client, ruta)


def sillas(client, id_viaje: int) -> list[dict]:
    r = client.get(f"{URL}/viajes/{id_viaje}/sillas")
    assert r.status_code == 200, r.text
    return r.json()


def ids_de(client, id_viaje: int, *numeros: int) -> list[int]:
    por_numero = {s["numero"]: s["idSilla"] for s in sillas(client, id_viaje)}
    return [por_numero[n] for n in numeros]


def reservar(client, headers, id_viaje: int, *numeros: int):
    cuerpo = {"idViaje": id_viaje, "idsSilla": ids_de(client, id_viaje, *numeros)}
    return client.post(f"{URL}/compras", json=cuerpo, headers=headers)


def pasajero(id_tiquete: int, documento: str = "52123456", nombres: str = "Laura", apellidos: str = "Gómez") -> dict:
    return {
        "idTiquete": id_tiquete,
        "tipoDocumento": "CC",
        "numeroDocumento": documento,
        "nombres": nombres,
        "apellidos": apellidos,
    }


def poner_pasajeros(client, headers, compra: dict, *pasajeros: dict):
    return client.put(f"{URL}/compras/{compra['idCompra']}/pasajeros", json={"pasajeros": list(pasajeros)}, headers=headers)


def pagar(client, headers, id_compra: int):
    return client.post(URL_PAGOS, json={"idCompra": id_compra, "metodo": "PSE"}, headers=headers)


def comprar(client, headers, id_viaje: int, *numeros: int) -> dict:
    """Reserva, pone un pasajero por silla y paga. Devuelve la compra PAGADA."""
    compra = reservar(client, headers, id_viaje, *numeros).json()
    datos = [pasajero(t["idTiquete"], documento=f"7{t['numeroSilla']:06d}") for t in compra["tiquetes"]]
    assert poner_pasajeros(client, headers, compra, *datos).status_code == 200
    assert pagar(client, headers, compra["idCompra"]).json()["estado"] == "APROBADO"
    return client.get(f"{URL}/compras/{compra['idCompra']}", headers=headers).json()


def vencer(sesion, id_compra: int, minutos_atras: int = 15) -> None:
    """Simula que pasó el tiempo: la reserva venció hace ``minutos_atras``."""
    pasado = datetime.now(timezone.utc) - timedelta(minutes=minutos_atras)
    with sesion() as db:
        compra = db.get(Compra, id_compra)
        compra.fecha_hora_expiracion = pasado
        for silla in compra.sillas_viaje:
            silla.reservada_hasta = pasado
        db.commit()


# ========================================================= flujo de compra
def test_flujo_completo_de_compra(client, ana, viaje, correos):
    assert {s["estado"] for s in sillas(client, viaje)} == {"DISPONIBLE"}
    assert len(sillas(client, viaje)) == 40

    r = reservar(client, ana, viaje, 7, 8)
    assert r.status_code == 201, r.text
    compra = r.json()
    assert compra["estado"] == "PENDIENTE_PAGO"
    assert compra["valorTotal"] == 190000  # 2 x $95.000: el precio sale del viaje
    assert compra["idViaje"] == viaje
    assert compra["listaParaPagar"] is False  # faltan los pasajeros
    assert [t["codigo"] for t in compra["tiquetes"]] == [None, None]  # código oculto hasta pagar
    assert compra["fechaHoraExpiracion"].endswith("Z")
    estados = {s["numero"]: s["estado"] for s in sillas(client, viaje)}
    assert estados[7] == estados[8] == "RESERVADA" and estados[9] == "DISPONIBLE"

    # Sin pasajeros no se puede pagar.
    r = pagar(client, ana, compra["idCompra"])
    assert r.status_code == 409 and "pasajeros" in r.json()["detail"]

    t1, t2 = (t["idTiquete"] for t in compra["tiquetes"])
    r = poner_pasajeros(client, ana, compra, pasajero(t1), pasajero(t2, "1098765432", "Pedro", "Ruiz"))
    assert r.status_code == 200, r.text
    assert r.json()["listaParaPagar"] is True

    pago = pagar(client, ana, compra["idCompra"]).json()
    assert pago["estado"] == "APROBADO" and pago["valor"] == 190000

    pagada = client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()
    assert pagada["estado"] == "PAGADA"
    codigos = [t["codigo"] for t in pagada["tiquetes"]]
    assert all(c and len(c) == LARGO_CODIGO for c in codigos) and len(set(codigos)) == 2
    assert {s["numero"]: s["estado"] for s in sillas(client, viaje)}[7] == "VENDIDA"

    # RF-22: el correo lleva los códigos.
    destinatario, asunto, cuerpo = correos.enviados[-1]
    assert destinatario == "1001@correo.com" and asunto == "Tus tiquetes de viaje"
    assert all(c in cuerpo for c in codigos)

    # RF-23
    mias = client.get(f"{URL}/compras/mias", headers=ana).json()
    assert [c["idCompra"] for c in mias] == [compra["idCompra"]]

    # RF-28 (admin)
    ventas = client.get(f"{URL}/viajes/{viaje}/ventas").json()
    assert ventas["sillasVendidas"] == 2 and ventas["recaudo"] == 190000 and ventas["capacidad"] == 40
    assert [p["numeroSilla"] for p in ventas["pasajeros"]] == [7, 8]
    assert ventas["pasajeros"][1]["nombres"] == "Pedro"


def test_la_misma_silla_no_se_vende_dos_veces(client, ana, beto, viaje):
    assert reservar(client, ana, viaje, 5).status_code == 201
    r = reservar(client, beto, viaje, 4, 5)
    assert r.status_code == 409 and "silla 5" in r.json()["detail"]
    # Nada quedó a medias: la silla 4 sigue libre.
    assert {s["numero"]: s["estado"] for s in sillas(client, viaje)}[4] == "DISPONIBLE"


def test_reglas_al_reservar(client, ana, ruta, viaje):
    otro = nuevo_viaje(client, ruta, horas=300, placa="ABC999", numero="202")
    silla_de_otro_bus = ids_de(client, otro, 1)
    r = client.post(f"{URL}/compras", json={"idViaje": viaje, "idsSilla": silla_de_otro_bus}, headers=ana)
    assert r.status_code == 404

    seis = ids_de(client, viaje, 1, 2, 3, 4, 5, 6)
    assert client.post(f"{URL}/compras", json={"idViaje": viaje, "idsSilla": seis}, headers=ana).status_code == 422
    repetida = ids_de(client, viaje, 1, 1)
    assert client.post(f"{URL}/compras", json={"idViaje": viaje, "idsSilla": repetida}, headers=ana).status_code == 422
    # El precio nunca lo manda el cliente.
    cuerpo = {"idViaje": viaje, "idsSilla": ids_de(client, viaje, 1), "valorTotal": 1}
    assert client.post(f"{URL}/compras", json=cuerpo, headers=ana).status_code == 422
    # Sin sesión no se reserva.
    sin_sesion = {"Authorization": ""}
    assert client.post(f"{URL}/compras", json={"idViaje": viaje, "idsSilla": ids_de(client, viaje, 1)}, headers=sin_sesion).status_code == 401


def test_no_se_vende_un_viaje_cancelado(client, ana, viaje):
    assert client.post(f"{URL_OPERACION}/viajes/{viaje}/cancelar").status_code == 200
    r = reservar(client, ana, viaje, 1)
    assert r.status_code == 409 and "no está a la venta" in r.json()["detail"]
    assert {s["estado"] for s in sillas(client, viaje)} == {"BLOQUEADA"}


def test_el_precio_queda_fijo_al_reservar(client, ana, viaje, sesion):
    compra = reservar(client, ana, viaje, 1).json()
    from app.models.operacion import Viaje

    with sesion() as db:
        db.get(Viaje, viaje).precio = Decimal("120000")
        db.commit()
    assert client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()["valorTotal"] == 95000


def test_maximo_de_compras_sin_pagar(client, ana, viaje):
    assert reservar(client, ana, viaje, 1).status_code == 201
    assert reservar(client, ana, viaje, 2).status_code == 201
    r = reservar(client, ana, viaje, 3)
    assert r.status_code == 409 and "sin pagar" in r.json()["detail"]


# ================================================================ expiración
def test_reserva_vencida_libera_la_silla(client, ana, beto, viaje, sesion):
    compra = reservar(client, ana, viaje, 10).json()
    vencer(sesion, compra["idCompra"])
    assert {s["numero"]: s["estado"] for s in sillas(client, viaje)}[10] == "DISPONIBLE"

    assert reservar(client, beto, viaje, 10).status_code == 201
    vieja = client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()
    assert vieja["estado"] == "EXPIRADA"
    assert vieja["tiquetes"][0]["estado"] == "CANCELADO"
    assert pagar(client, ana, compra["idCompra"]).status_code == 409


def test_en_el_margen_de_pago_la_silla_sigue_apartada(client, ana, beto, viaje, sesion):
    """Vencida hace 1 minuto (< margen de 2): ya no se puede pagar, pero nadie más la toma."""
    compra = reservar(client, ana, viaje, 10).json()
    vencer(sesion, compra["idCompra"], minutos_atras=1)
    assert pagar(client, ana, compra["idCompra"]).status_code == 409
    assert reservar(client, beto, viaje, 10).status_code == 409


def test_no_expira_si_el_pago_esta_en_la_pasarela(client, ana, beto, viaje, sesion):
    compra = reservar(client, ana, viaje, 10).json()
    with sesion() as db:  # un cobro que quedó PENDIENTE (la pasarela no ha respondido)
        db.add(Pago(id_compra=compra["idCompra"], id_usuario=2, metodo="PSE", valor=Decimal("95000"), estado=EstadoPago.PENDIENTE))
        db.commit()
    vencer(sesion, compra["idCompra"])
    assert reservar(client, beto, viaje, 10).status_code == 409
    assert client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()["estado"] == "PENDIENTE_PAGO"


# ================================================================ pasajeros
def test_quitar_pasajero_libera_la_silla(client, ana, viaje):
    compra = reservar(client, ana, viaje, 1, 2).json()
    t1, t2 = (t["idTiquete"] for t in compra["tiquetes"])

    r = client.delete(f"{URL}/compras/{compra['idCompra']}/tiquetes/{t1}", headers=ana)
    assert r.status_code == 200 and r.json()["valorTotal"] == 95000
    assert {s["numero"]: s["estado"] for s in sillas(client, viaje)}[1] == "DISPONIBLE"

    r = client.delete(f"{URL}/compras/{compra['idCompra']}/tiquetes/{t2}", headers=ana)
    assert r.json()["estado"] == "CANCELADA"  # sin tiquetes la compra no sirve


def test_no_se_modifica_con_un_pago_en_proceso(client, ana, viaje, sesion):
    compra = reservar(client, ana, viaje, 1, 2).json()
    with sesion() as db:
        db.add(Pago(id_compra=compra["idCompra"], id_usuario=2, metodo="PSE", valor=Decimal("190000"), estado=EstadoPago.PENDIENTE))
        db.commit()
    t1 = compra["tiquetes"][0]["idTiquete"]
    r = client.delete(f"{URL}/compras/{compra['idCompra']}/tiquetes/{t1}", headers=ana)
    assert r.status_code == 409 and "pago en proceso" in r.json()["detail"]


def test_pasajero_se_reutiliza_solo_con_el_mismo_nombre(client, ana, beto, viaje):
    primera = reservar(client, ana, viaje, 1).json()
    assert poner_pasajeros(client, ana, primera, pasajero(primera["tiquetes"][0]["idTiquete"])).status_code == 200

    segunda = reservar(client, beto, viaje, 2).json()
    t = segunda["tiquetes"][0]["idTiquete"]
    r = poner_pasajeros(client, beto, segunda, pasajero(t, nombres="Otra", apellidos="Persona"))
    assert r.status_code == 409 and "otros nombres" in r.json()["detail"]
    r = poner_pasajeros(client, beto, segunda, pasajero(t, nombres="LAURA", apellidos="gómez"))
    assert r.status_code == 200
    assert r.json()["tiquetes"][0]["pasajero"]["idPasajero"] == 1  # el mismo registro


def test_un_pasajero_no_ocupa_dos_sillas(client, ana, viaje):
    compra = reservar(client, ana, viaje, 1, 2).json()
    t1, t2 = (t["idTiquete"] for t in compra["tiquetes"])
    assert poner_pasajeros(client, ana, compra, pasajero(t1)).status_code == 200
    r = poner_pasajeros(client, ana, compra, pasajero(t2))
    assert r.status_code == 409


def test_nombres_de_pasajero_sin_html(client, ana, viaje):
    compra = reservar(client, ana, viaje, 1).json()
    t = compra["tiquetes"][0]["idTiquete"]
    r = poner_pasajeros(client, ana, compra, pasajero(t, nombres="<script>alert(1)</script>"))
    assert r.status_code == 422


def test_autocompletar_solo_pasajeros_propios(client, ana, beto, viaje):
    compra = reservar(client, ana, viaje, 1).json()
    poner_pasajeros(client, ana, compra, pasajero(compra["tiquetes"][0]["idTiquete"]))
    params = {"tipoDocumento": "CC", "numeroDocumento": "52123456"}
    r = client.get(f"{URL}/pasajeros", params=params, headers=ana)
    assert r.status_code == 200 and r.json()["nombres"] == "Laura"
    assert client.get(f"{URL}/pasajeros", params=params, headers=beto).status_code == 404


# ===================================================================== IDOR
def test_un_cliente_no_toca_compras_ajenas(client, ana, beto, viaje):
    compra = comprar(client, ana, viaje, 3)
    id_compra, id_tiquete = compra["idCompra"], compra["tiquetes"][0]["idTiquete"]
    assert client.get(f"{URL}/compras/{id_compra}", headers=beto).status_code == 404
    assert poner_pasajeros(client, beto, compra, pasajero(id_tiquete)).status_code == 404
    assert client.delete(f"{URL}/compras/{id_compra}/tiquetes/{id_tiquete}", headers=beto).status_code == 404
    assert client.get(f"{URL}/tiquetes/{id_tiquete}/cancelacion/simular", headers=beto).status_code == 404
    assert client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=beto).status_code == 404
    assert client.get(f"{URL}/compras/mias", headers=beto).json() == []
    assert client.get(f"{URL}/viajes/{viaje}/ventas", headers=beto).status_code == 403


# ============================================================ cancelaciones
def test_cancelar_con_reembolso_del_90(client, ana, beto, viaje):
    compra = comprar(client, ana, viaje, 3)
    id_tiquete = compra["tiquetes"][0]["idTiquete"]

    simulacion = client.get(f"{URL}/tiquetes/{id_tiquete}/cancelacion/simular", headers=ana).json()
    assert simulacion["puedeCancelarse"] is True
    assert simulacion["porcentajeReembolso"] == 90 and simulacion["valorReembolso"] == 85500

    r = client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=ana)
    assert r.status_code == 200, r.text
    assert r.json()["valorReembolso"] == 85500 and r.json()["estadoReembolso"] == "PROCESADO"

    tiquete = client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()["tiquetes"][0]
    assert tiquete["estado"] == "CANCELADO"
    assert tiquete["cancelacion"]["estadoReembolso"] == "PROCESADO"
    # La silla se puede volver a vender (índice parcial: solo un tiquete ACTIVO).
    assert reservar(client, beto, viaje, 3).status_code == 201
    # No se cancela dos veces.
    assert client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=ana).status_code == 409


@pytest.mark.parametrize(("horas", "porcentaje"), [(30, 70), (5, 50)])
def test_tabla_de_reembolso(client, ana, ruta, horas, porcentaje):
    viaje = nuevo_viaje(client, ruta, horas=horas)
    compra = comprar(client, ana, viaje, 1)
    id_tiquete = compra["tiquetes"][0]["idTiquete"]
    r = client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=ana)
    assert r.json()["porcentajeReembolso"] == porcentaje


def test_no_se_cancela_con_menos_de_2_horas(client, ana, ruta):
    viaje = nuevo_viaje(client, ruta, horas=1.5)
    compra = comprar(client, ana, viaje, 1)
    id_tiquete = compra["tiquetes"][0]["idTiquete"]
    simulacion = client.get(f"{URL}/tiquetes/{id_tiquete}/cancelacion/simular", headers=ana).json()
    assert simulacion["puedeCancelarse"] is False and "2 horas" in simulacion["motivo"]
    assert client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=ana).status_code == 409


def test_politica_en_los_limites() -> None:
    porcentaje = Cancelacion.obtener_porcentaje
    assert porcentaje(Decimal("48")) == 90
    assert porcentaje(Decimal("47.99")) == 70
    assert porcentaje(Decimal("24")) == 70
    assert porcentaje(Decimal("23.99")) == 50
    assert porcentaje(Decimal("2")) == 50
    assert porcentaje(Decimal("1.99")) == 0


def test_tiquete_sin_pagar_no_se_cancela(client, ana, viaje):
    compra = reservar(client, ana, viaje, 1).json()
    id_tiquete = compra["tiquetes"][0]["idTiquete"]
    assert client.post(f"{URL}/tiquetes/{id_tiquete}/cancelar", headers=ana).status_code == 409


def test_si_la_pasarela_no_devuelve_la_cancelacion_queda(client, ana, viaje, pasarela):
    compra = comprar(client, ana, viaje, 1)
    pasarela.aprobar_reembolsos = False
    r = client.post(f"{URL}/tiquetes/{compra['tiquetes'][0]['idTiquete']}/cancelar", headers=ana)
    assert r.status_code == 200 and r.json()["estadoReembolso"] == "FALLIDO"  # el admin lo reintenta en Pagos


# ======================================================== viaje cancelado
def test_la_empresa_cancela_el_viaje(client, ana, beto, viaje, correos, sesion):
    pagada = comprar(client, ana, viaje, 1, 2)
    pendiente = reservar(client, beto, viaje, 3).json()

    # Con sillas vendidas no se cambia el bus.
    otro_bus = crear_bus(client, placa="ZZZ111", numero="303")
    assert client.put(f"{URL_OPERACION}/viajes/{viaje}/bus", json={"idBus": otro_bus}).status_code == 409

    assert client.post(f"{URL_OPERACION}/viajes/{viaje}/cancelar").status_code == 200

    compra = client.get(f"{URL}/compras/{pagada['idCompra']}", headers=ana).json()
    for tiquete in compra["tiquetes"]:
        assert tiquete["estado"] == "CANCELADO"
        assert tiquete["cancelacion"]["porcentajeReembolso"] == 100
        assert tiquete["cancelacion"]["estadoReembolso"] == "PROCESADO"
    assert client.get(f"{URL}/compras/{pendiente['idCompra']}", headers=beto).json()["estado"] == "CANCELADA"
    avisos = [c for c in correos.enviados if c[1] == "Tu viaje fue cancelado"]
    assert len(avisos) == 1 and avisos[0][0] == "1001@correo.com"


def test_sin_pasarela_el_admin_vuelve_a_pedir_el_reembolso(client, ana, viaje, pasarela, caplog):
    compra = comprar(client, ana, viaje, 1)

    def sin_pasarela():
        raise RuntimeError("pasarela caída")

    app.dependency_overrides[get_ventas_de_viaje] = lambda: servicio.TiquetesDeViaje(sin_pasarela, NotificacionesConsola)
    with caplog.at_level(logging.CRITICAL):
        assert client.post(f"{URL_OPERACION}/viajes/{viaje}/cancelar").status_code == 200
    assert "CONCILIAR" in caplog.text

    cancelacion = client.get(f"{URL}/compras/{compra['idCompra']}", headers=ana).json()["tiquetes"][0]["cancelacion"]
    assert cancelacion["estadoReembolso"] is None
    url = f"{URL}/cancelaciones/{cancelacion['idCancelacion']}/reembolso"
    assert client.post(url, headers=ana).status_code == 403  # solo admin
    r = client.post(url)
    assert r.status_code == 200 and r.json()["valor"] == 95000 and r.json()["estado"] == "PROCESADO"
    assert client.post(url).status_code == 409  # una cancelación, un reembolso


# ===================================================== puerto con Pagos
def test_no_se_confirma_si_el_total_cambio(client, ana, viaje, sesion):
    compra = reservar(client, ana, viaje, 1, 2).json()
    with sesion() as db:
        assert servicio.ComprasDeVentas().confirmar_compra(db, compra["idCompra"], Decimal("95000")) is False
        assert servicio.ComprasDeVentas().confirmar_compra(db, compra["idCompra"], Decimal("190000")) is True


def test_si_el_correo_falla_la_compra_sigue_pagada(client, ana, viaje, caplog):
    def correo_caido():
        raise RuntimeError("SMTP caído")

    app.dependency_overrides[get_consulta_compras] = lambda: servicio.ComprasDeVentas(correo_caido)
    compra = comprar(client, ana, viaje, 1)
    assert compra["estado"] == "PAGADA"
    assert "No se pudo enviar el correo" in caplog.text


# ====================================================== base de datos
def test_indice_un_solo_tiquete_activo_por_silla(client, ana, viaje, sesion):
    reservar(client, ana, viaje, 1)
    with sesion() as db:
        original = db.scalars(select(Tiquete)).one()
        db.add(Tiquete(id_compra=original.id_compra, id_silla_viaje=original.id_silla_viaje, valor=Decimal("1")))
        with pytest.raises(IntegrityError):
            db.commit()


def test_dos_cambios_a_la_misma_silla_el_segundo_falla(client, ana, viaje, sesion):
    """Bloqueo optimista (columna version): el segundo en guardar recibe 409."""
    reservar(client, ana, viaje, 1)  # crea las sillas del viaje
    from sqlalchemy.orm.exc import StaleDataError

    with sesion() as db1, sesion() as db2:
        s1 = db1.scalars(select(SillaViaje).where(SillaViaje.numero_silla == 2)).one()
        s2 = db2.scalars(select(SillaViaje).where(SillaViaje.numero_silla == 2)).one()
        s1.estado = EstadoSilla.BLOQUEADA
        db1.commit()
        s2.estado = EstadoSilla.RESERVADA
        with pytest.raises(StaleDataError):
            db2.commit()


def test_codigo_de_tiquete() -> None:
    codigos = {generar_codigo_tiquete() for _ in range(500)}
    assert len(codigos) == 500
    assert all(re.fullmatch(r"[A-HJ-NP-Z2-9]{10}", c) for c in codigos)


def test_puertos_en_un_solo_sentido() -> None:
    """Operación y Pagos no importan Ventas: main.py les conecta la implementación."""
    for archivo in ("services/operacion.py", "services/pagos.py"):
        codigo = (APP / archivo).read_text(encoding="utf-8")
        importa = r"^\s*(from app\.\w+\.ventas import|from app\.\w+ import .*\bventas\b|import app\.\w+\.ventas)"
        assert not re.search(importa, codigo, re.M), archivo


# ================================================= PostgreSQL (opcional)
PG_URL = os.getenv("PRUEBAS_POSTGRES_URL")


@pytest.mark.skipif(not PG_URL, reason="define PRUEBAS_POSTGRES_URL para probar la carrera en PostgreSQL")
def test_carrera_por_la_misma_silla_en_postgresql(monkeypatch):
    """10 clientes piden a la vez las sillas 1 y 2 (en distinto orden): solo uno gana."""
    from app.core.security import UsuarioAutenticado
    from app.models.operacion import Bus, Ciudad, Ruta, Silla, Viaje
    from app.schemas.ventas import CompraCrear

    engine = create_engine(PG_URL)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    Sesion = sessionmaker(bind=engine, autoflush=False)
    with Sesion() as db:
        a, b = Ciudad(nombre="A", departamento="X"), Ciudad(nombre="B", departamento="X")
        ruta = Ruta(ciudad_origen=a, ciudad_destino=b, distancia_km=10, duracion_estimada_min=60, precio_base=1000)
        bus = Bus(placa="AAA111", numero_interno="1", marca="M", modelo=2022, capacidad=4)
        bus.sillas = [Silla(numero=n, ubicacion="VENTANA") for n in range(1, 5)]
        salida = datetime.now(timezone.utc) + timedelta(days=5)
        viaje = Viaje(ruta=ruta, bus=bus, fecha_hora_salida=salida, fecha_hora_llegada_estimada=salida + timedelta(hours=1), precio=1000, id_admin_creador=1)
        db.add(viaje)
        db.commit()
        id_viaje, ids = viaje.id_viaje, [s.id_silla for s in bus.sillas]

    resultados: list[str] = []
    barrera = threading.Barrier(10)

    def intentar(n: int) -> None:
        orden = [ids[0], ids[1]] if n % 2 else [ids[1], ids[0]]
        with Sesion() as db:
            barrera.wait()
            try:
                servicio.reservar_sillas(db, CompraCrear(id_viaje=id_viaje, ids_silla=orden), UsuarioAutenticado(100 + n, Rol.CLIENTE))
                resultados.append("ok")
            except Exception as error:  # 409 de negocio, de UNIQUE o de versión
                resultados.append(type(error).__name__)

    hilos = [threading.Thread(target=intentar, args=(n,)) for n in range(10)]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()

    assert resultados.count("ok") == 1, resultados
    with Sesion() as db:
        activos = db.scalars(select(Tiquete).where(Tiquete.estado == EstadoTiquete.ACTIVO)).all()
        assert sorted(t.silla_viaje.id_silla for t in activos) == sorted(ids[:2])
        assert db.scalars(select(Compra).where(Compra.estado == EstadoCompra.PENDIENTE_PAGO)).all().__len__() == 1
    Base.metadata.drop_all(engine)
    engine.dispose()
