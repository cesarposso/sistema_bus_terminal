"""Costura Operación -> Ventas y buscador de viajes (revisión de arquitectura, punto 4)."""

import re
from pathlib import Path

import pytest

from app.main import app
from app.enums import EstadoViaje
from app.models.operacion import Viaje
from app.services.operacion import get_ventas_de_viaje
from tests.test_operacion import (  # noqa: F401 - fixtures y ayudantes compartidos
    URL,
    client,
    crear_bus,
    dia_futuro,
    programar,
    ruta,
    salida,
)

APP = Path(__file__).resolve().parents[1] / "app"


class SinVentas:
    """Solo para pruebas de Operación aislada: nada vendido."""

    def hay_sillas_vendidas(self, db, id_viaje: int) -> bool:
        return False

    def al_cambiar_bus(self, db, id_viaje: int) -> None:
        return None

    def al_iniciar_viaje(self, db, id_viaje: int) -> None:
        return None

    def cancelar_tiquetes_del_viaje(self, db, id_viaje: int) -> None:
        return None

    def despues_de_cancelar_viaje(self, db, id_viaje: int) -> None:
        return None

    def ocupadas_por_viaje(self, db, ids_viaje: list[int]) -> dict[int, int]:
        return {}

    def usuario_tiene_compra_en_viaje(self, db, id_usuario: int, id_viaje: int) -> bool:
        return False


class VentasFalsas(SinVentas):
    """Hace de Ventas: se le dice si hay sillas vendidas y anota lo que le piden."""

    def __init__(self) -> None:
        self.vendidas: set[int] = set()
        self.fallar_al_cancelar = False
        self.llamadas: list[tuple[str, int, bool, EstadoViaje]] = []

    def hay_sillas_vendidas(self, db, id_viaje):
        return id_viaje in self.vendidas

    def cancelar_tiquetes_del_viaje(self, db, id_viaje):
        estado = db.get(Viaje, id_viaje).estado
        self.llamadas.append(("cancelar_tiquetes", id_viaje, db.in_transaction(), estado))
        if self.fallar_al_cancelar:
            raise RuntimeError("Ventas falló")

    def despues_de_cancelar_viaje(self, db, id_viaje):
        en_transaccion = db.in_transaction()  # antes de leer: ¿ya se confirmó?
        self.llamadas.append(("despues", id_viaje, en_transaccion, db.get(Viaje, id_viaje).estado))


@pytest.fixture
def ventas(client) -> VentasFalsas:
    falsas = VentasFalsas()
    app.dependency_overrides[get_ventas_de_viaje] = lambda: falsas
    return falsas


# ------------------------------------------------------------- buscador

def test_todo_viaje_encontrado_tiene_sillas(client, ruta):
    """El bug: el buscador mostraba viajes sin bus y luego /sillas respondía 409."""
    body = client.get(f"{URL}/rutas/{ruta}").json()
    con_bus = programar(client, ruta, salida(hora=6), idBus=crear_bus(client)).json()
    programar(client, ruta, salida(hora=9))  # sin bus
    params = {"idOrigen": body["idCiudadOrigen"], "idDestino": body["idCiudadDestino"], "fecha": dia_futuro().isoformat()}
    encontrados = client.get(f"{URL}/viajes/buscar", params=params).json()
    assert [v["idViaje"] for v in encontrados] == [con_bus["idViaje"]]
    for viaje in encontrados:
        assert client.get(f"{URL}/viajes/{viaje['idViaje']}/sillas").status_code == 200


# -------------------------------------------------- cambio de bus vs. ventas

def test_no_se_cambia_el_bus_si_hay_sillas_vendidas(client, ruta, ventas):
    bus1, bus2 = crear_bus(client), crear_bus(client, placa="ABC999", numero="202")
    viaje = programar(client, ruta, idBus=bus1).json()["idViaje"]
    ventas.vendidas.add(viaje)

    r = client.put(f"{URL}/viajes/{viaje}/bus", json={"idBus": bus2})
    assert r.status_code == 409 and "sillas vendidas" in r.json()["detail"]
    # Volver a poner el mismo bus no cambia nada: se permite.
    assert client.put(f"{URL}/viajes/{viaje}/bus", json={"idBus": bus1}).status_code == 200

    ventas.vendidas.clear()
    assert client.put(f"{URL}/viajes/{viaje}/bus", json={"idBus": bus2}).json()["idBus"] == bus2


# ------------------------------------------------------ cancelar el viaje

def test_cancelar_avisa_a_ventas_en_orden(client, ruta, ventas):
    viaje = programar(client, ruta).json()["idViaje"]
    assert client.post(f"{URL}/viajes/{viaje}/cancelar").json()["estado"] == "CANCELADO"
    assert ventas.llamadas == [
        # Dentro de la transacción, con el viaje ya marcado (aún sin confirmar).
        ("cancelar_tiquetes", viaje, True, EstadoViaje.CANCELADO),
        # Después del commit: aquí Ventas pedirá los reembolsos.
        ("despues", viaje, False, EstadoViaje.CANCELADO),
    ]


def test_si_ventas_falla_el_viaje_no_se_cancela(client, ruta, ventas):
    viaje = programar(client, ruta).json()["idViaje"]
    ventas.fallar_al_cancelar = True
    with pytest.raises(RuntimeError):
        client.post(f"{URL}/viajes/{viaje}/cancelar")
    assert client.get(f"{URL}/viajes/{viaje}").json()["estado"] == "PROGRAMADO"
    assert [nombre for nombre, *_ in ventas.llamadas] == ["cancelar_tiquetes"]  # no hubo reembolsos


# ------------------------------------------------ dependencia en un sentido

def test_operacion_nunca_importa_ventas() -> None:
    for capa in ("services", "repositories", "routers", "models", "schemas"):
        codigo = (APP / capa / "operacion.py").read_text(encoding="utf-8")
        assert not re.search(r"(from|import)\s+app\.\w+\.ventas|from app\.\w+ import ventas", codigo), capa
    from app.services import operacion, pagos

    assert not hasattr(operacion, "SinVentas")
    assert not hasattr(operacion, "configurar_ventas")
    assert not hasattr(pagos, "configurar_compras")
