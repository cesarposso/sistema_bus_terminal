from datetime import datetime, timezone

from app.schemas.operacion import ViajeEjemplo


def listar_viajes_ejemplo() -> list[ViajeEjemplo]:
    # TODO: reemplazar por consulta real a repositories/operacion.py.
    return [
        ViajeEjemplo(
            id_viaje=1,
            id_ruta=10,
            origen="Bogotá",
            destino="Medellín",
            fecha_salida=datetime(2026, 12, 1, 8, 30, tzinfo=timezone.utc),
            precio=95000.0,
            estado="PROGRAMADO",
        )
    ]
