"""Pruebas del dominio Operación (ciudades, rutas, buses, conductores y viajes).

Igual que en Pagos: cada prueba usa una base SQLite en memoria nueva, así que
no toca la base real ni dependen unas de otras.
"""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import app.models  # noqa: F401 - registra los modelos
from app.core.database import get_db
from app.core.dependencies import UsuarioAutenticado, requiere_admin, usuario_opcional
from app.main import app
from app.enums import EstadoViaje, Rol
from app.models.operacion import Viaje
from app.services.operacion import ZONA_COLOMBIA, viaje_se_puede_vender

URL = "/api/v1/operacion"
COL = ZONA_COLOMBIA
ID_ADMIN = 7  # administrador simulado que "inicia sesión" en estas pruebas


@pytest.fixture
def client(cliente_bd) -> TestClient:
    # Estas pruebas son de reglas de negocio, no de permisos: se simula un admin.
    # Los permisos reales (401/403) se prueban al final y en test_identidad.py.
    admin = UsuarioAutenticado(id_usuario=ID_ADMIN, rol=Rol.ADMINISTRADOR)
    app.dependency_overrides[requiere_admin] = lambda: admin
    app.dependency_overrides[usuario_opcional] = lambda: admin  # consultas que muestran más al admin
    return cliente_bd


# --------------------------------------------------------------- ayudantes
def dia_futuro(dias: int = 10) -> date:
    return (datetime.now(COL) + timedelta(days=dias)).date()


def salida(dias: int = 10, hora: int = 8, minuto: int = 0) -> str:
    """Fecha y hora futura en hora de Colombia, en texto ISO con zona."""
    return datetime.combine(dia_futuro(dias), datetime.min.time(), tzinfo=COL).replace(
        hour=hora, minute=minuto
    ).isoformat()


def crear_ciudad(client, nombre="Bogotá", departamento="Cundinamarca") -> int:
    r = client.post(f"{URL}/ciudades", json={"nombre": nombre, "departamento": departamento})
    assert r.status_code == 201, r.text
    return r.json()["idCiudad"]


def crear_ruta(client, origen: int, destino: int, duracion=540, precio=95000) -> int:
    r = client.post(
        f"{URL}/rutas",
        json={
            "idCiudadOrigen": origen,
            "idCiudadDestino": destino,
            "distanciaKm": 415.5,
            "duracionEstimadaMin": duracion,
            "precioBase": precio,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["idRuta"]


def crear_bus(client, placa="SXT123", numero="101", capacidad=40) -> int:
    r = client.post(
        f"{URL}/buses",
        json={"placa": placa, "numeroInterno": numero, "marca": "Marcopolo", "modelo": 2022, "capacidad": capacidad},
    )
    assert r.status_code == 201, r.text
    return r.json()["idBus"]


def crear_conductor(client, documento="1012345678", licencia="LIC-0001", categoria="C2", vence=None) -> int:
    vence = vence or (date.today() + timedelta(days=365)).isoformat()
    r = client.post(
        f"{URL}/conductores",
        json={
            "tipoDocumento": "CC",
            "numeroDocumento": documento,
            "nombres": "Carlos",
            "apellidos": "Pérez",
            "telefono": "3001234567",
            "numeroLicencia": licencia,
            "categoriaLicencia": categoria,
            "fechaVencimientoLicencia": vence,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["idConductor"]


def programar(client, id_ruta: int, fecha_salida: str | None = None, **extra):
    cuerpo = {"idRuta": id_ruta, "fechaHoraSalida": fecha_salida or salida(), **extra}
    return client.post(f"{URL}/viajes", json=cuerpo)


@pytest.fixture
def ruta(client) -> int:
    """Ruta Bogotá -> Medellín de 9 horas (540 min) y $95.000."""
    bogota = crear_ciudad(client)
    medellin = crear_ciudad(client, "Medellín", "Antioquia")
    return crear_ruta(client, bogota, medellin)


# ================================================================ ciudades
def test_ciudad_no_se_repite(client):
    crear_ciudad(client)
    r = client.post(f"{URL}/ciudades", json={"nombre": "bogotá", "departamento": "cundinamarca"})
    assert r.status_code == 409
    assert len(client.get(f"{URL}/ciudades").json()) == 1


# =================================================================== rutas
def test_ruta_se_crea_con_sus_ciudades_en_camelcase(client, ruta):
    body = client.get(f"{URL}/rutas/{ruta}").json()
    assert body["ciudadOrigen"]["nombre"] == "Bogotá"
    assert body["ciudadDestino"]["nombre"] == "Medellín"
    assert body["precioBase"] == 95000
    assert body["distanciaKm"] == 415.5
    assert body["activa"] is True
    assert "precio_base" not in body


def test_ruta_reglas_origen_destino(client):
    a = crear_ciudad(client)
    b = crear_ciudad(client, "Cali", "Valle del Cauca")
    datos = {"distanciaKm": 460, "duracionEstimadaMin": 600, "precioBase": 110000}

    misma = client.post(f"{URL}/rutas", json={**datos, "idCiudadOrigen": a, "idCiudadDestino": a})
    assert misma.status_code == 409

    no_existe = client.post(f"{URL}/rutas", json={**datos, "idCiudadOrigen": a, "idCiudadDestino": 999})
    assert no_existe.status_code == 404

    crear_ruta(client, a, b)
    repetida = client.post(f"{URL}/rutas", json={**datos, "idCiudadOrigen": a, "idCiudadDestino": b})
    assert repetida.status_code == 409

    # La vuelta (Cali -> Bogotá) es otra ruta, sí se permite.
    crear_ruta(client, b, a)


def test_ruta_rechaza_precio_negativo(client):
    a, b = crear_ciudad(client), crear_ciudad(client, "Cali", "Valle del Cauca")
    r = client.post(
        f"{URL}/rutas",
        json={"idCiudadOrigen": a, "idCiudadDestino": b, "distanciaKm": 460, "duracionEstimadaMin": 600, "precioBase": -5},
    )
    assert r.status_code == 422


def test_modificar_ruta_no_cambia_viajes_ya_programados(client, ruta):
    viaje = programar(client, ruta).json()
    r = client.put(f"{URL}/rutas/{ruta}", json={"distanciaKm": 420, "duracionEstimadaMin": 600, "precioBase": 99000})
    assert r.status_code == 200
    assert r.json()["precioBase"] == 99000
    assert client.get(f"{URL}/viajes/{viaje['idViaje']}").json()["precio"] == 95000


def test_desactivar_ruta(client, ruta):
    viaje = programar(client, ruta).json()
    # Con viajes pendientes no se puede.
    assert client.post(f"{URL}/rutas/{ruta}/desactivar").status_code == 409

    client.post(f"{URL}/viajes/{viaje['idViaje']}/cancelar")
    r = client.post(f"{URL}/rutas/{ruta}/desactivar")
    assert r.status_code == 200
    assert r.json()["activa"] is False

    assert client.get(f"{URL}/rutas").json() == []
    inactivas = client.get(f"{URL}/rutas", params={"incluirInactivas": True})
    assert inactivas.status_code == 200
    assert len(inactivas.json()) == 1
    assert programar(client, ruta).status_code == 409


# ========================================================== buses y sillas
def test_bus_crea_sus_sillas_ventana_y_pasillo(client):
    id_bus = crear_bus(client, capacidad=8)
    sillas = client.get(f"{URL}/buses/{id_bus}/sillas").json()
    assert [s["numero"] for s in sillas] == list(range(1, 9))
    assert [s["ubicacion"][0] for s in sillas] == list("VPPVVPPV")


def test_bus_placa_se_normaliza_y_no_se_repite(client):
    r = client.post(
        f"{URL}/buses",
        json={"placa": " sxt123 ", "numeroInterno": "101", "marca": "Marcopolo", "modelo": 2022, "capacidad": 40},
    )
    assert r.json()["placa"] == "SXT123"
    otra = client.post(
        f"{URL}/buses",
        json={"placa": "SXT123", "numeroInterno": "202", "marca": "Busscar", "modelo": 2020, "capacidad": 40},
    )
    assert otra.status_code == 409


def test_bus_placa_invalida(client):
    r = client.post(
        f"{URL}/buses",
        json={"placa": "12ABC", "numeroInterno": "1", "marca": "Marcopolo", "modelo": 2022, "capacidad": 40},
    )
    assert r.status_code == 422


# ============================================================= conductores
def test_conductor_no_se_repite(client):
    crear_conductor(client)
    r = client.post(
        f"{URL}/conductores",
        json={
            "tipoDocumento": "CC", "numeroDocumento": "999999", "nombres": "Ana", "apellidos": "Ruiz",
            "telefono": "3000000000", "numeroLicencia": "lic-0001", "categoriaLicencia": "C3",
            "fechaVencimientoLicencia": "2030-01-01",
        },
    )
    assert r.status_code == 409  # misma licencia (se compara en mayúscula)


def test_actualizar_conductor(client):
    c = crear_conductor(client)
    r = client.patch(f"{URL}/conductores/{c}", json={"telefono": "3109998877"})
    assert r.status_code == 200
    assert r.json()["telefono"] == "3109998877"


# ================================================================== viajes
def test_programar_viaje_calcula_llegada_y_usa_precio_base(client, ruta):
    r = programar(client, ruta, salida(hora=8))
    assert r.status_code == 201, r.text
    v = r.json()
    assert v["estado"] == "PROGRAMADO"
    assert v["precio"] == 95000
    assert v["origen"] == "Bogotá" and v["destino"] == "Medellín"
    sale = datetime.fromisoformat(v["fechaHoraSalida"])
    llega = datetime.fromisoformat(v["fechaHoraLlegadaEstimada"])
    assert llega - sale == timedelta(minutes=540)
    assert sale.utcoffset() == timedelta(0)  # siempre responde en UTC
    assert sale.astimezone(COL).hour == 8


def test_programar_viaje_con_precio_propio(client, ruta):
    assert programar(client, ruta, precio=120000).json()["precio"] == 120000


def test_programar_viaje_en_el_pasado_o_sin_zona(client, ruta):
    ayer = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    assert programar(client, ruta, ayer).status_code == 409
    sin_zona = datetime.combine(dia_futuro(), datetime.min.time()).isoformat()
    assert programar(client, ruta, sin_zona).status_code == 422


def test_asignar_bus_evita_cruces_de_horario(client, ruta):
    bus = crear_bus(client)
    v1 = programar(client, ruta, salida(hora=6), idBus=bus).json()
    assert v1["idBus"] == bus

    # 6:00 + 9 h = 15:00. Un viaje a las 10:00 se cruza.
    v2 = programar(client, ruta, salida(hora=10)).json()
    r = client.put(f"{URL}/viajes/{v2['idViaje']}/bus", json={"idBus": bus})
    assert r.status_code == 409
    assert "ya tiene el viaje" in r.json()["detail"]

    # A las 16:00 ya está libre.
    v3 = programar(client, ruta, salida(hora=16)).json()
    assert client.put(f"{URL}/viajes/{v3['idViaje']}/bus", json={"idBus": bus}).status_code == 200


def test_viaje_cancelado_libera_el_bus(client, ruta):
    bus = crear_bus(client)
    v1 = programar(client, ruta, salida(hora=6), idBus=bus).json()
    client.post(f"{URL}/viajes/{v1['idViaje']}/cancelar")
    assert programar(client, ruta, salida(hora=7), idBus=bus).status_code == 201


def test_bus_en_mantenimiento_no_se_asigna(client, ruta):
    bus = crear_bus(client)
    client.patch(f"{URL}/buses/{bus}/estado", json={"estado": "EN_MANTENIMIENTO"})
    assert programar(client, ruta, idBus=bus).status_code == 409


def test_bus_con_viajes_pendientes_no_sale_de_servicio(client, ruta):
    bus = crear_bus(client)
    programar(client, ruta, idBus=bus)
    r = client.patch(f"{URL}/buses/{bus}/estado", json={"estado": "INACTIVO"})
    assert r.status_code == 409


def test_conductor_reglas_de_licencia_y_cruces(client, ruta):
    v = programar(client, ruta, salida(dias=10, hora=6)).json()
    url = f"{URL}/viajes/{v['idViaje']}/conductor"

    vencida = crear_conductor(client, "111111", "LIC-1", vence=dia_futuro(5).isoformat())
    assert client.put(url, json={"idConductor": vencida}).status_code == 409

    categoria_c1 = crear_conductor(client, "222222", "LIC-2", categoria="C1")
    r = client.put(url, json={"idConductor": categoria_c1})
    assert r.status_code == 409
    assert "C2 o C3" in r.json()["detail"]

    bueno = crear_conductor(client, "333333", "LIC-3")
    assert client.put(url, json={"idConductor": bueno}).json()["idConductor"] == bueno

    cruzado = programar(client, ruta, salida(dias=10, hora=12)).json()
    r = client.put(f"{URL}/viajes/{cruzado['idViaje']}/conductor", json={"idConductor": bueno})
    assert r.status_code == 409


def test_ciclo_de_vida_del_viaje(client, ruta):
    v = programar(client, ruta).json()
    base = f"{URL}/viajes/{v['idViaje']}"

    assert client.post(f"{base}/iniciar").status_code == 409  # falta bus y conductor
    client.put(f"{base}/bus", json={"idBus": crear_bus(client)})
    client.put(f"{base}/conductor", json={"idConductor": crear_conductor(client)})

    assert client.post(f"{base}/finalizar").status_code == 409  # aún no ha iniciado
    assert client.post(f"{base}/iniciar").json()["estado"] == "EN_CURSO"
    assert client.post(f"{base}/cancelar").status_code == 409  # ya salió
    assert client.post(f"{base}/finalizar").json()["estado"] == "FINALIZADO"
    assert client.put(f"{base}/bus", json={"idBus": 1}).status_code == 409


def test_viaje_no_existe(client):
    assert client.get(f"{URL}/viajes/999").status_code == 404
    assert client.post(f"{URL}/viajes/999/cancelar").status_code == 404


def test_listar_viajes_camelcase_y_filtro(client, ruta):
    v1 = programar(client, ruta, salida(hora=6)).json()
    programar(client, ruta, salida(hora=12))
    client.post(f"{URL}/viajes/{v1['idViaje']}/cancelar")

    todos = client.get(f"{URL}/viajes").json()
    assert len(todos) == 2
    assert "idViaje" in todos[0] and "id_viaje" not in todos[0]
    cancelados = client.get(f"{URL}/viajes", params={"estado": "CANCELADO"}).json()
    assert [v["idViaje"] for v in cancelados] == [v1["idViaje"]]


# ================================================= búsqueda (lo que ve el cliente)
def test_buscar_viajes_por_dia_en_hora_colombia(client, ruta):
    ruta_body = client.get(f"{URL}/rutas/{ruta}").json()
    origen, destino = ruta_body["idCiudadOrigen"], ruta_body["idCiudadDestino"]

    def bus(n: int) -> int:
        return crear_bus(client, placa=f"BUS{n:03d}", numero=str(500 + n))

    # 11:30 p. m. en Colombia = 4:30 a. m. UTC del día siguiente: debe salir en el MISMO día local.
    nocturno = programar(client, ruta, salida(dias=10, hora=23, minuto=30), idBus=bus(1)).json()
    manana = programar(client, ruta, salida(dias=10, hora=6), idBus=bus(2)).json()
    otro_dia = programar(client, ruta, salida(dias=11, hora=6), idBus=bus(3)).json()
    cancelado = programar(client, ruta, salida(dias=10, hora=14), idBus=bus(4)).json()
    client.post(f"{URL}/viajes/{cancelado['idViaje']}/cancelar")
    # Sin bus no hay sillas: no se puede vender, así que no aparece en la búsqueda.
    sin_bus = programar(client, ruta, salida(dias=10, hora=9)).json()

    params = {"idOrigen": origen, "idDestino": destino, "fecha": dia_futuro(10).isoformat()}
    encontrados = [v["idViaje"] for v in client.get(f"{URL}/viajes/buscar", params=params).json()]
    assert encontrados == [manana["idViaje"], nocturno["idViaje"]]  # ordenados por hora
    assert otro_dia["idViaje"] not in encontrados
    assert sin_bus["idViaje"] not in encontrados

    # Al revés (Medellín -> Bogotá) no hay viajes.
    params_vuelta = {**params, "idOrigen": destino, "idDestino": origen}
    assert client.get(f"{URL}/viajes/buscar", params=params_vuelta).json() == []


def test_buscar_viajes_sin_filtros_devuelve_catalogo_disponible(client, ruta):
    ruta_body = client.get(f"{URL}/rutas/{ruta}").json()
    origen, destino = ruta_body["idCiudadOrigen"], ruta_body["idCiudadDestino"]
    id_bus = crear_bus(client, placa="CAT101", numero="910")
    con_bus = programar(client, ruta, salida(dias=5, hora=10), idBus=id_bus).json()
    sin_bus = programar(client, ruta, salida(dias=5, hora=12)).json()

    catalogo = client.get(f"{URL}/viajes/buscar").json()
    ids = [v["idViaje"] for v in catalogo]
    assert con_bus["idViaje"] in ids
    assert sin_bus["idViaje"] not in ids

    solo_origen = [v["idViaje"] for v in client.get(f"{URL}/viajes/buscar", params={"idOrigen": origen}).json()]
    assert con_bus["idViaje"] in solo_origen
    assert client.get(f"{URL}/viajes/buscar", params={"idOrigen": destino}).json() == []


# ======================================== interfaz para la Central de tiquetes
def test_sillas_del_viaje(client, ruta):
    v = programar(client, ruta).json()
    url = f"{URL}/viajes/{v['idViaje']}/sillas"
    assert client.get(url).status_code == 409  # todavía sin bus

    client.put(f"{URL}/viajes/{v['idViaje']}/bus", json={"idBus": crear_bus(client, capacidad=12)})
    sillas = client.get(url).json()
    assert len(sillas) == 12
    assert set(sillas[0]) == {"idSilla", "numero", "ubicacion"}


def test_horas_para_salida_y_si_se_puede_vender():
    sale = datetime(2026, 12, 1, 13, 0, tzinfo=timezone.utc)
    viaje = Viaje(fecha_hora_salida=sale, estado=EstadoViaje.PROGRAMADO, id_bus=1, precio=Decimal("95000"))

    assert viaje.horas_para_salida(sale - timedelta(hours=30)) == Decimal("30.00")
    assert viaje.horas_para_salida(sale - timedelta(minutes=90)) == Decimal("1.50")
    assert viaje_se_puede_vender(viaje, sale - timedelta(hours=1)) is True
    assert viaje_se_puede_vender(viaje, sale + timedelta(minutes=1)) is False  # ya salió

    viaje.id_bus = None
    assert viaje_se_puede_vender(viaje, sale - timedelta(hours=1)) is False  # sin bus no hay sillas


# ================================================================ permisos
def test_viaje_guarda_el_admin_del_token(client, ruta):
    r = programar(client, ruta, idAdminCreador=999)  # el valor del JSON se ignora
    assert r.status_code == 201, r.text
    assert r.json()["idAdminCreador"] == ID_ADMIN


def _como_visitante() -> None:
    """Quita el admin simulado: desde aquí se exige token de verdad."""
    del app.dependency_overrides[requiere_admin]
    del app.dependency_overrides[usuario_opcional]


def test_sin_token_no_se_puede_administrar_pero_si_consultar(client, ruta):
    _como_visitante()
    assert client.post(f"{URL}/ciudades", json={"nombre": "Cali", "departamento": "Valle"}).status_code == 401
    assert client.post(f"{URL}/rutas/{ruta}/desactivar").status_code == 401
    assert client.get(f"{URL}/conductores").status_code == 401
    assert client.get(f"{URL}/viajes").status_code == 401
    assert programar(client, ruta).status_code == 401
    # Consultas públicas para el cliente que compra tiquetes
    assert client.get(f"{URL}/ciudades").status_code == 200
    assert client.get(f"{URL}/rutas").status_code == 200
    assert client.get(f"{URL}/rutas/{ruta}").status_code == 200


def test_cliente_con_sesion_recibe_403(client, ruta, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "secret_key", "clave-solo-para-pruebas-1234567890")
    _como_visitante()
    registro = {
        "tipoDocumento": "CC", "numeroDocumento": "1094000111", "nombres": "Ana", "apellidos": "Pérez",
        "correo": "ana@correo.com", "telefono": "3001234567", "contrasena": "Clave1234",
    }
    assert client.post("/api/v1/usuarios", json=registro).status_code == 201
    token = client.post("/api/v1/auth/login", json={"correo": "ana@correo.com", "contrasena": "Clave1234"})
    headers = {"Authorization": f"Bearer {token.json()['accessToken']}"}
    r = client.post(f"{URL}/ciudades", json={"nombre": "Cali", "departamento": "Valle"}, headers=headers)
    assert r.status_code == 403


def test_visitante_no_ve_rutas_inactivas(client, ruta):
    client.post(f"{URL}/rutas/{ruta}/desactivar")
    _como_visitante()
    assert client.get(f"{URL}/rutas", params={"incluirInactivas": True}).status_code == 403
    assert client.get(f"{URL}/rutas/{ruta}").status_code == 404
    assert client.get(f"{URL}/rutas").json() == []


def test_visitante_ve_viaje_programado_sin_datos_internos(client, ruta):
    v = programar(client, ruta, idBus=crear_bus(client), idConductor=crear_conductor(client)).json()
    assert v["idAdminCreador"] == ID_ADMIN  # el admin sí ve todo
    _como_visitante()
    r = client.get(f"{URL}/viajes/{v['idViaje']}")
    assert r.status_code == 200
    publico = r.json()
    assert publico["idViaje"] == v["idViaje"] and publico["precio"] == 95000
    assert publico["placaBus"] == "SXT123"
    for interno in ("idAdminCreador", "idBus", "idConductor"):
        assert interno not in publico
    assert client.get(f"{URL}/viajes/{v['idViaje']}/sillas").status_code == 200


def test_visitante_no_ve_viajes_cancelados_ni_finalizados(client, ruta):
    cancelado = programar(client, ruta, salida(hora=6)).json()["idViaje"]
    client.post(f"{URL}/viajes/{cancelado}/cancelar")
    assert client.get(f"{URL}/viajes/{cancelado}").status_code == 200  # admin sí
    _como_visitante()
    assert client.get(f"{URL}/viajes/{cancelado}").status_code == 404
    assert client.get(f"{URL}/viajes/{cancelado}/sillas").status_code == 404


def test_busqueda_publica_no_expone_datos_internos(client, ruta):
    ruta_body = client.get(f"{URL}/rutas/{ruta}").json()
    programar(client, ruta, salida(dias=10, hora=6), idBus=crear_bus(client))
    _como_visitante()
    params = {
        "idOrigen": ruta_body["idCiudadOrigen"],
        "idDestino": ruta_body["idCiudadDestino"],
        "fecha": dia_futuro(10).isoformat(),
    }
    (viaje,) = client.get(f"{URL}/viajes/buscar", params=params).json()
    assert "idAdminCreador" not in viaje and "idConductor" not in viaje and "idBus" not in viaje


@pytest.mark.parametrize(
    "tabla, columna",
    [("rutas", "precio_base"), ("viajes", "precio"), ("buses", "capacidad")],
)
def test_la_base_rechaza_numeros_no_positivos(client, ruta, tabla, columna):
    """CHECK (> 0) en la base, por si alguien se salta la API (pgAdmin, scripts)."""
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    programar(client, ruta)
    crear_bus(client)
    db = next(app.dependency_overrides[get_db]())
    with pytest.raises(IntegrityError):
        db.execute(text(f"UPDATE {tabla} SET {columna} = -1"))
        db.commit()
    db.rollback()
    db.close()


def test_la_base_rechaza_estados_que_no_existen(client, ruta):
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    programar(client, ruta)
    db = next(app.dependency_overrides[get_db]())
    with pytest.raises(IntegrityError):
        db.execute(text("UPDATE viajes SET estado = 'REGALADO'"))
        db.commit()
    db.rollback()
    db.close()


def test_sqlite_revisa_llaves_foraneas(client):
    """PRAGMA foreign_keys=ON: SQLite ya no acepta un viaje con una ruta que no existe."""
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    db = next(app.dependency_overrides[get_db]())
    with pytest.raises(IntegrityError):
        db.execute(text(
            "INSERT INTO viajes (id_ruta, id_admin_creador, fecha_hora_salida, fecha_hora_llegada_estimada, precio, estado) "
            "VALUES (999, 1, '2030-01-01', '2030-01-02', 1000, 'PROGRAMADO')"
        ))
        db.commit()
    db.rollback()
    db.close()


def test_ciudad_normaliza_tildes_y_unicode_en_sqlite(client):
    crear_ciudad(client, "Bogotá", "Cundinamarca")
    assert client.post(f"{URL}/ciudades", json={"nombre": "Bogota", "departamento": "cundinamarca"}).status_code == 409
    assert client.post(f"{URL}/ciudades", json={"nombre": "BOGOTÁ", "departamento": "CUNDINAMARCA"}).status_code == 409


def test_iniciar_viaje_impide_doble_en_curso_para_bus_y_conductor(client, ruta):
    b1 = crear_bus(client, placa="BUS101", numero="101")
    b2 = crear_bus(client, placa="BUS202", numero="202")
    c1 = crear_conductor(client, documento="111111", licencia="LIC-A")
    c2 = crear_conductor(client, documento="222222", licencia="LIC-B")

    v1 = programar(client, ruta, salida(dias=2, hora=6), idBus=b1, idConductor=c1).json()["idViaje"]
    v2 = programar(client, ruta, salida(dias=3, hora=6), idBus=b1, idConductor=c2).json()["idViaje"]
    v3 = programar(client, ruta, salida(dias=4, hora=6), idBus=b2, idConductor=c1).json()["idViaje"]

    assert client.post(f"{URL}/viajes/{v1}/iniciar").status_code == 200
    r_bus = client.post(f"{URL}/viajes/{v2}/iniciar")
    assert r_bus.status_code == 409 and "EN_CURSO" in r_bus.json()["detail"]
    r_cond = client.post(f"{URL}/viajes/{v3}/iniciar")
    assert r_cond.status_code == 409 and "EN_CURSO" in r_cond.json()["detail"]


def test_buscar_viajes_paginado(client, ruta):
    for i in range(3):
        programar(client, ruta, salida(dias=5 + i, hora=8), idBus=crear_bus(client, placa=f"PAG{i:03d}", numero=str(800 + i)))
    r = client.get(f"{URL}/viajes/buscar", params={"limite": 2, "desde": 0})
    assert r.status_code == 200 and len(r.json()) == 2
    r2 = client.get(f"{URL}/viajes/buscar", params={"limite": 2, "desde": 2})
    assert r2.status_code == 200 and len(r2.json()) == 1
    assert client.get(f"{URL}/viajes/buscar", params={"limite": 101}).status_code == 422


def test_actualizar_conductor_completo_duplicados_y_categoria(client, ruta):
    c1 = crear_conductor(client, documento="DOC1001", licencia="LIC-1001", categoria="C2")
    crear_conductor(client, documento="DOC2002", licencia="LIC-2002", categoria="C3")

    # Actualización completa de campos y re-guardado con su propio documento/licencia
    ok = client.patch(
        f"{URL}/conductores/{c1}",
        json={
            "tipoDocumento": "CE",
            "numeroDocumento": "DOC1001",
            "nombres": "Ana Maria",
            "apellidos": "Lopez",
            "telefono": "3019876543",
            "numeroLicencia": "LIC-1001",
            "categoriaLicencia": "C3",
        },
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["nombres"] == "Ana Maria"
    assert ok.json()["categoriaLicencia"] == "C3"

    # Duplicar documento o licencia de otro conductor -> 409
    dup_doc = client.patch(f"{URL}/conductores/{c1}", json={"numeroDocumento": "DOC2002"})
    assert dup_doc.status_code == 409
    dup_lic = client.patch(f"{URL}/conductores/{c1}", json={"numeroLicencia": "LIC-2002"})
    assert dup_lic.status_code == 409

    # Con viaje pendiente, bajar a C1 falla (409); sin viaje pendiente, permite
    v = programar(client, ruta, idBus=crear_bus(client), idConductor=c1).json()["idViaje"]
    assert client.patch(f"{URL}/conductores/{c1}", json={"categoriaLicencia": "C1"}).status_code == 409
    assert client.post(f"{URL}/viajes/{v}/cancelar").status_code == 200
    assert client.patch(f"{URL}/conductores/{c1}", json={"categoriaLicencia": "C1"}).status_code == 200
