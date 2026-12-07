"""Script semilla (seed) idempotente para poblar la base en demo local.

Uso desde la raíz del repo:
    backend\\.venv\\Scripts\\python.exe backend/seed.py
Uso desde backend/:
    python seed.py
"""

from __future__ import annotations

import os
import sys
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

ROOT_BACKEND = Path(__file__).resolve().parent
if str(ROOT_BACKEND) not in sys.path:
    sys.path.insert(0, str(ROOT_BACKEND))

import app.models  # noqa: E402,F401 - registra todas las tablas en Base.metadata
from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.database import SessionLocal, confirmar  # noqa: E402
from app.core.security import contrasena_hash  # noqa: E402
from app.core.tiempo import a_utc, ahora_utc  # noqa: E402
from app.enums import (  # noqa: E402
    CategoriaLicencia,
    EstadoBus,
    EstadoConductor,
    EstadoUsuario,
    EstadoViaje,
    Rol,
    TipoDocumento,
)
from app.models.identidad import Usuario  # noqa: E402
from app.models.operacion import Bus, Ciudad, Conductor, Ruta, Viaje  # noqa: E402
from app.services.operacion import ZONA_COLOMBIA  # noqa: E402

CIUDADES_BASE: tuple[tuple[str, str], ...] = (
    ("Bogotá", "Cundinamarca"),
    ("Medellín", "Antioquia"),
    ("Cali", "Valle del Cauca"),
    ("Barranquilla", "Atlántico"),
    ("Cartagena", "Bolívar"),
    ("Bucaramanga", "Santander"),
    ("Montería", "Córdoba"),
    ("Valledupar", "Cesar"),
)

# (origen, destino, distancia_km, duracion_min, precio_base)
RUTAS_BASE: tuple[tuple[str, str, Decimal, int, Decimal], ...] = (
    ("Bogotá", "Medellín", Decimal("415.00"), 540, Decimal("98000.00")),
    ("Bogotá", "Cali", Decimal("460.00"), 600, Decimal("112000.00")),
    ("Barranquilla", "Cartagena", Decimal("125.00"), 135, Decimal("42000.00")),
    ("Bucaramanga", "Bogotá", Decimal("395.00"), 480, Decimal("92000.00")),
    ("Montería", "Medellín", Decimal("405.00"), 510, Decimal("108000.00")),
    ("Valledupar", "Barranquilla", Decimal("300.00"), 270, Decimal("68000.00")),
)

# (placa, numero_interno, marca, modelo, capacidad)
BUSES_BASE: tuple[tuple[str, str, str, int, int], ...] = (
    ("VJY101", "BUS-01", "Mercedes-Benz", 2024, 40),
    ("VJY202", "BUS-02", "Scania", 2025, 40),
    ("VJY303", "BUS-03", "Volvo", 2024, 40),
)

# (documento, nombres, apellidos, telefono, licencia, categoria)
CONDUCTORES_BASE: tuple[tuple[str, str, str, str, str, CategoriaLicencia], ...] = (
    ("1010000001", "Carlos Andres", "Gomez Ruiz", "3101000001", "LIC-10100001", CategoriaLicencia.C3),
    ("1010000002", "Laura Sofia", "Mendoza Diaz", "3101000002", "LIC-10100002", CategoriaLicencia.C2),
    ("1010000003", "Julian Felipe", "Vargas Castro", "3101000003", "LIC-10100003", CategoriaLicencia.C3),
)

# Programacion (dias desde hoy en Colombia, hora local, indice bus/conductor):
# Mismo bus/conductor 2 solo se repite el dia +1 cuando ya termino el trayecto de 10:00 (~12:15).
PROGRAMACION_VIAJES: tuple[tuple[int, int, int], ...] = (
    (1, 8, 0),
    (1, 9, 1),
    (1, 10, 2),
    (1, 15, 2),
    (2, 8, 0),
    (2, 10, 1),
)


def _clave_seed(nombre_env: str, valor_demo: str) -> str:
    valor = os.getenv(nombre_env, "").strip()
    if valor:
        return valor
    if not settings.es_desarrollo:
        raise RuntimeError(
            f"Fuera de desarrollo debes definir {nombre_env} en el entorno antes de ejecutar seed.py"
        )
    return valor_demo


def _asegurar_usuario(
    db: Session,
    *,
    correo: str,
    numero_documento: str,
    nombres: str,
    apellidos: str,
    telefono: str,
    rol: Rol,
    clave: str,
) -> tuple[Usuario, bool]:
    existente = db.scalars(
        select(Usuario).where(
            (func.lower(Usuario.correo) == func.lower(correo))
            | (Usuario.numero_documento == numero_documento)
        )
    ).first()
    if existente is not None:
        return existente, False

    usuario = Usuario(
        tipo_documento=TipoDocumento.CC,
        numero_documento=numero_documento,
        nombres=nombres,
        apellidos=apellidos,
        correo=correo.lower(),
        telefono=telefono,
        contrasena_hash=contrasena_hash(clave),
        rol=rol,
        estado=EstadoUsuario.ACTIVO,
    )
    db.add(usuario)
    db.flush()
    return usuario, True


def poblar_base(db: Session) -> dict[str, int]:
    """Inserta datos iniciales de demo de forma idempotente y retorna los conteos creados."""
    creados = {
        "usuarios": 0,
        "ciudades": 0,
        "rutas": 0,
        "buses": 0,
        "sillas": 0,
        "conductores": 0,
        "viajes": 0,
    }

    admin_clave = _clave_seed("SEED_ADMIN_CLAVE", "Admin2026!")
    cliente_clave = _clave_seed("SEED_CLIENTE_CLAVE", "Cliente2026!")

    admin, admin_nuevo = _asegurar_usuario(
        db,
        correo="admin@viajandoya.com",
        numero_documento="1000000001",
        nombres="Admin",
        apellidos="Terminal",
        telefono="3001000001",
        rol=Rol.ADMINISTRADOR,
        clave=admin_clave,
    )
    if admin_nuevo:
        creados["usuarios"] += 1

    _, cliente_nuevo = _asegurar_usuario(
        db,
        correo="cliente@viajandoya.com",
        numero_documento="1000000002",
        nombres="Cliente",
        apellidos="Demo",
        telefono="3001000002",
        rol=Rol.CLIENTE,
        clave=cliente_clave,
    )
    if cliente_nuevo:
        creados["usuarios"] += 1

    ciudades: dict[str, Ciudad] = {}
    for nombre, departamento in CIUDADES_BASE:
        ciudad = db.scalars(
            select(Ciudad).where(
                func.lower(Ciudad.nombre) == func.lower(nombre),
                func.lower(Ciudad.departamento) == func.lower(departamento),
            )
        ).first()
        if ciudad is None:
            ciudad = Ciudad(nombre=nombre, departamento=departamento)
            db.add(ciudad)
            db.flush()
            creados["ciudades"] += 1
        ciudades[nombre] = ciudad

    rutas: list[Ruta] = []
    for origen, destino, distancia, duracion, precio_base in RUTAS_BASE:
        c_origen = ciudades[origen]
        c_destino = ciudades[destino]
        ruta = db.scalars(
            select(Ruta).where(
                Ruta.id_ciudad_origen == c_origen.id_ciudad,
                Ruta.id_ciudad_destino == c_destino.id_ciudad,
            )
        ).first()
        if ruta is None:
            ruta = Ruta(
                id_ciudad_origen=c_origen.id_ciudad,
                id_ciudad_destino=c_destino.id_ciudad,
                distancia_km=distancia,
                duracion_estimada_min=duracion,
                precio_base=precio_base,
                activa=True,
            )
            db.add(ruta)
            db.flush()
            creados["rutas"] += 1
        rutas.append(ruta)

    buses: list[Bus] = []
    for placa, interno, marca, modelo, capacidad in BUSES_BASE:
        bus = db.scalars(select(Bus).where(Bus.placa == placa)).first()
        if bus is None:
            bus = Bus(
                placa=placa,
                numero_interno=interno,
                marca=marca,
                modelo=modelo,
                capacidad=capacidad,
                estado=EstadoBus.ACTIVO,
            )
            bus.generar_sillas()
            db.add(bus)
            db.flush()
            creados["buses"] += 1
            creados["sillas"] += len(bus.sillas)
        buses.append(bus)

    conductores: list[Conductor] = []
    for doc, nombres, apellidos, telefono, licencia, categoria in CONDUCTORES_BASE:
        conductor = db.scalars(
            select(Conductor).where(Conductor.numero_documento == doc)
        ).first()
        if conductor is None:
            conductor = Conductor(
                tipo_documento=TipoDocumento.CC,
                numero_documento=doc,
                nombres=nombres,
                apellidos=apellidos,
                telefono=telefono,
                numero_licencia=licencia,
                categoria_licencia=categoria,
                fecha_vencimiento_licencia=date(2030, 12, 31),
                estado=EstadoConductor.ACTIVO,
            )
            db.add(conductor)
            db.flush()
            creados["conductores"] += 1
        conductores.append(conductor)

    hoy_col = ahora_utc().astimezone(ZONA_COLOMBIA).date()
    manana_inicio_utc = a_utc(
        datetime.combine(hoy_col + timedelta(days=1), time(0, 0), tzinfo=ZONA_COLOMBIA)
    )
    for idx, ruta in enumerate(rutas):
        viaje_existente = db.scalars(
            select(Viaje).where(
                Viaje.id_ruta == ruta.id_ruta,
                Viaje.estado == EstadoViaje.PROGRAMADO,
                Viaje.id_bus.is_not(None),
                Viaje.fecha_hora_salida >= manana_inicio_utc,
            )
        ).first()
        if viaje_existente is not None:
            continue

        dias_offset, hora_col, idx_unidad = PROGRAMACION_VIAJES[idx]
        fecha_col = hoy_col + timedelta(days=dias_offset)
        salida = a_utc(datetime.combine(fecha_col, time(hora_col, 0), tzinfo=ZONA_COLOMBIA))
        llegada = salida + timedelta(minutes=ruta.duracion_estimada_min)

        bus_elegido = None
        for offset in range(len(buses)):
            candidato = buses[(idx_unidad + offset) % len(buses)]
            cruce_bus = db.scalars(
                select(Viaje).where(
                    Viaje.id_bus == candidato.id_bus,
                    Viaje.estado.in_([EstadoViaje.PROGRAMADO, EstadoViaje.EN_CURSO]),
                    Viaje.fecha_hora_salida < llegada,
                    Viaje.fecha_hora_llegada_estimada > salida,
                )
            ).first()
            if cruce_bus is None:
                bus_elegido = candidato
                break

        conductor_elegido = None
        for offset in range(len(conductores)):
            candidato_c = conductores[(idx_unidad + offset) % len(conductores)]
            cruce_cond = db.scalars(
                select(Viaje).where(
                    Viaje.id_conductor == candidato_c.id_conductor,
                    Viaje.estado.in_([EstadoViaje.PROGRAMADO, EstadoViaje.EN_CURSO]),
                    Viaje.fecha_hora_salida < llegada,
                    Viaje.fecha_hora_llegada_estimada > salida,
                )
            ).first()
            if cruce_cond is None:
                conductor_elegido = candidato_c
                break

        if bus_elegido is None or conductor_elegido is None:
            continue

        viaje = Viaje(
            id_ruta=ruta.id_ruta,
            ruta=ruta,
            id_bus=bus_elegido.id_bus,
            id_conductor=conductor_elegido.id_conductor,
            id_admin_creador=admin.id_usuario,
            fecha_hora_salida=salida,
            fecha_hora_llegada_estimada=llegada,
            precio=ruta.precio_base,
            estado=EstadoViaje.PROGRAMADO,
        )
        db.add(viaje)
        db.flush()
        creados["viajes"] += 1

    confirmar(db)
    return creados


def main() -> None:
    with SessionLocal() as db:
        try:
            creados = poblar_base(db)
        except IntegrityError:
            db.rollback()
            print("Seed omitido: la base de datos ya contiene los registros iniciales.")
            return
    print("Seed completado. Registros creados:", creados)
    print("Usuario administrador demo: admin@viajandoya.com")
    print("Usuario cliente demo: cliente@viajandoya.com")


if __name__ == "__main__":
    main()
