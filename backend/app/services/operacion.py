"""Reglas de negocio del dominio Operación (rutas, flota y despachos).

Reglas implementadas:

Ciudades y rutas
1. No se repite una ciudad (mismo nombre y departamento).
2. Una ruta va entre dos ciudades distintas y no se repite el par origen-destino.
3. Desactivar una ruta no borra nada, pero no se puede si tiene viajes
   pendientes (PROGRAMADO o EN_CURSO). Una ruta inactiva no admite viajes nuevos.

Buses y conductores
4. Placa y número interno únicos. Al registrar un bus se crean sus sillas.
5. Documento y número de licencia del conductor únicos.
6. No se saca de servicio a un bus o conductor con viajes pendientes.

Viajes
7. Solo se programa en una ruta activa y con salida en el futuro.
   La llegada estimada = salida + duración de la ruta. Si no se envía precio,
   se usa el precio base de la ruta.
8. Para asignar un bus: el viaje debe estar PROGRAMADO, el bus ACTIVO y sin
   otro viaje que se cruce en horario.
9. Para asignar un conductor: ACTIVO, licencia vigente el día de llegada,
   categoría C2 o C3 (las que permiten manejar buses) y sin cruces de horario.
10. Ciclo de vida: PROGRAMADO -> EN_CURSO -> FINALIZADO, o PROGRAMADO -> CANCELADO.
    Para iniciar el viaje debe tener bus y conductor.

Búsqueda
11. El buscador público solo muestra viajes que se pueden vender: PROGRAMADOS,
    con bus asignado y que no han salido (igual que ``viaje_se_puede_vender``).

Relación con Ventas (Central de tiquetes), en UNA sola dirección:
- Ventas -> Operación: Ventas llama las funciones de "API interna para Ventas"
  (al final del archivo). Puede importar este módulo.
- Operación -> Ventas: PROHIBIDO importar ``app.services.ventas`` (crearía un
  ciclo). Cuando Operación necesita algo de Ventas lo pide por el puerto
  ``VentasDeViaje`` (un Protocol definido AQUÍ). Ventas lo implementa y se
  conecta en ``main.py`` con ``app.dependency_overrides``. Si nadie lo conecta,
  se usa ``VentasNoConectadas``, que FALLA (503) en vez de suponer que no hay
  nada vendido. Una prueba vigila que este archivo no importe Ventas.

Concurrencia (dos administradores, o un administrador y un cliente a la vez):
- Toda operación que cambia un viaje lo bloquea primero (``FOR UPDATE``), y
  luego al bus o conductor que asigna. Las reservas de Ventas toman el viaje
  con ``FOR SHARE``: si el administrador cancela el viaje o cambia el bus, la
  reserva espera (o él espera a la reserva), nunca se cruzan a medias.
- Orden de bloqueo en todo el backend: viaje -> compras -> sillas. Mismo
  orden en todas partes = sin bloqueos mutuos (deadlocks).
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import ROUND_FLOOR, Decimal
from typing import Protocol

from sqlalchemy.orm import Session

from app.core.tiempo import a_utc, ahora_utc
from app.enums import CategoriaLicencia, EstadoBus, EstadoConductor, EstadoViaje, UbicacionSilla
from app.models.operacion import (
    Bus,
    Ciudad,
    Conductor,
    Ruta,
    Viaje,
)
from app.core.database import confirmar
from app.core.exceptions import NoEncontradoError, ReglaNegocioError, ServicioNoDisponibleError
from app.repositories import operacion as repo
from app.schemas.operacion import (
    BusCrear,
    CiudadCrear,
    ConductorActualizar,
    ConductorCrear,
    RutaCrear,
    RutaModificar,
    ViajeCrear,
)

# Colombia no tiene horario de verano: siempre es UTC-5.
# Se usa para que "buscar viajes del 1 de diciembre" sea el día en hora colombiana.
ZONA_COLOMBIA = timezone(timedelta(hours=-5), name="America/Bogota")
CATEGORIAS_PARA_BUS = (CategoriaLicencia.C2, CategoriaLicencia.C3)
# Viajes que un cliente o visitante puede consultar (con ruta activa).
ESTADOS_PUBLICOS = (EstadoViaje.PROGRAMADO, EstadoViaje.EN_CURSO)
# El buscador acepta fechas en este rango; fuera de él la base daría error 500.
FECHA_MINIMA_BUSQUEDA = date(2020, 1, 1)
FECHA_MAXIMA_BUSQUEDA = date(2100, 12, 31)


# ============================================= puerto hacia Ventas (un sentido)
class VentasDeViaje(Protocol):
    """Lo único que Operación necesita saber de Ventas. Lo implementa Ventas
    (``services.ventas_puertos.TiquetesDeViaje``). Todos los métodos, salvo
    ``despues_de_cancelar_viaje``, corren DENTRO de la transacción de Operación
    y sin commit."""

    def hay_sillas_vendidas(self, db: Session, id_viaje: int) -> bool:
        """¿Hay tiquetes pagados, reservas vigentes o pagos en curso en este viaje?"""
        ...

    def al_cambiar_bus(self, db: Session, id_viaje: int) -> None:
        """El viaje cambió de bus (y no tenía nada vendido): Ventas quita las
        sillas del bus anterior para que no queden huérfanas."""
        ...

    def al_iniciar_viaje(self, db: Session, id_viaje: int) -> None:
        """El bus salió: las compras sin pagar del viaje vencen ya mismo."""
        ...

    def cancelar_tiquetes_del_viaje(self, db: Session, id_viaje: int) -> None:
        """Cancela los tiquetes del viaje. Así la cancelación del viaje y la de
        sus tiquetes se guardan juntas o no se guarda ninguna."""
        ...

    def despues_de_cancelar_viaje(self, db: Session, id_viaje: int) -> None:
        """Se llama DESPUÉS del commit, en segundo plano y con su propia sesión:
        aquí Ventas pide los reembolsos a Pagos y avisa a los compradores."""
        ...

    def ocupadas_por_viaje(self, db: Session, ids_viaje: list[int]) -> dict[int, int]:
        """Cantidad de sillas vendidas o retenidas en cada viaje."""
        ...

    def usuario_tiene_compra_en_viaje(self, db: Session, id_usuario: int, id_viaje: int) -> bool:
        """True si el usuario tiene al menos una compra asociada a este viaje."""
        ...


class VentasNoConectadas:
    """Lo que se usa si ``main.py`` no conectó Ventas: falla con 503.

    Antes se suponía "no hay nada vendido" y se podía cambiar el bus o
    cancelar un viaje dejando tiquetes pagados sin reembolso.
    """

    def _fallar(self, *_args, **_kwargs):
        raise ServicioNoDisponibleError("El dominio Ventas no está conectado: no se puede modificar el viaje")

    def usuario_tiene_compra_en_viaje(self, *_args, **_kwargs) -> bool:
        return False

    hay_sillas_vendidas = al_cambiar_bus = al_iniciar_viaje = _fallar
    cancelar_tiquetes_del_viaje = despues_de_cancelar_viaje = ocupadas_por_viaje = _fallar


def get_ventas_de_viaje() -> VentasDeViaje:
    """Dependencia de FastAPI (``main.py`` y las pruebas la reemplazan por su implementación)."""
    return VentasNoConectadas()


# ======================================================================= Ciudad
def crear_ciudad(db: Session, datos: CiudadCrear) -> Ciudad:
    if repo.buscar_ciudad(db, datos.nombre, datos.departamento):
        raise ReglaNegocioError(f"La ciudad {datos.nombre} ({datos.departamento}) ya existe")
    ciudad = Ciudad(nombre=datos.nombre, departamento=datos.departamento)
    repo.guardar(db, ciudad)
    confirmar(db)
    return ciudad


def listar_ciudades(db: Session) -> list[Ciudad]:
    return repo.listar_ciudades(db)


def obtener_ciudad(db: Session, id_ciudad: int) -> Ciudad:
    ciudad = repo.obtener_ciudad(db, id_ciudad)
    if ciudad is None:
        raise NoEncontradoError(f"Ciudad {id_ciudad} no encontrada")
    return ciudad


# ========================================================================= Ruta
def crear_ruta(db: Session, datos: RutaCrear) -> Ruta:
    if datos.id_ciudad_origen == datos.id_ciudad_destino:
        raise ReglaNegocioError("La ciudad de origen y la de destino deben ser distintas")
    obtener_ciudad(db, datos.id_ciudad_origen)
    obtener_ciudad(db, datos.id_ciudad_destino)
    if repo.buscar_ruta(db, datos.id_ciudad_origen, datos.id_ciudad_destino):
        raise ReglaNegocioError("Ya existe una ruta con ese origen y destino")

    ruta = Ruta(
        id_ciudad_origen=datos.id_ciudad_origen,
        id_ciudad_destino=datos.id_ciudad_destino,
        distancia_km=datos.distancia_km,
        duracion_estimada_min=datos.duracion_estimada_min,
        precio_base=datos.precio_base,
        activa=True,
    )
    repo.guardar(db, ruta)
    confirmar(db)
    db.refresh(ruta)
    return ruta


def listar_rutas(db: Session, solo_activas: bool = True) -> list[Ruta]:
    return repo.listar_rutas(db, solo_activas)


def obtener_ruta(db: Session, id_ruta: int) -> Ruta:
    ruta = repo.obtener_ruta(db, id_ruta)
    if ruta is None:
        raise NoEncontradoError(f"Ruta {id_ruta} no encontrada")
    return ruta


def modificar_ruta(db: Session, id_ruta: int, datos: RutaModificar) -> Ruta:
    """Cambia distancia, duración y precio base. Los viajes ya programados
    conservan su precio y su hora de llegada (son una "foto" del momento)."""
    ruta = obtener_ruta(db, id_ruta)
    ruta.modificar(datos.distancia_km, datos.duracion_estimada_min, datos.precio_base)
    confirmar(db)
    db.refresh(ruta)
    return ruta


def desactivar_ruta(db: Session, id_ruta: int) -> Ruta:
    ruta = _ruta_bloqueada(db, id_ruta)
    if repo.hay_viajes_pendientes(db, id_ruta=id_ruta):
        raise ReglaNegocioError("La ruta tiene viajes pendientes; cancélelos o finalícelos primero")
    ruta.desactivar()
    confirmar(db)
    db.refresh(ruta)
    return ruta


def activar_ruta(db: Session, id_ruta: int) -> Ruta:
    """Vuelve a habilitar una ruta desactivada (antes no había cómo)."""
    ruta = _ruta_bloqueada(db, id_ruta)
    ruta.activar()
    confirmar(db)
    db.refresh(ruta)
    return ruta


def _ruta_bloqueada(db: Session, id_ruta: int) -> Ruta:
    ruta = repo.obtener_ruta_para_actualizar(db, id_ruta)
    if ruta is None:
        raise NoEncontradoError(f"Ruta {id_ruta} no encontrada")
    return ruta


# ========================================================================== Bus
def registrar_bus(db: Session, datos: BusCrear) -> Bus:
    if repo.buscar_bus_por_placa_o_numero(db, datos.placa, datos.numero_interno):
        raise ReglaNegocioError("Ya existe un bus con esa placa o ese número interno")
    bus = Bus(
        placa=datos.placa,
        numero_interno=datos.numero_interno,
        marca=datos.marca,
        modelo=datos.modelo,
        capacidad=datos.capacidad,
        estado=EstadoBus.ACTIVO,
    )
    bus.generar_sillas()
    repo.guardar(db, bus)
    confirmar(db)
    db.refresh(bus)
    return bus


def listar_buses(db: Session) -> list[Bus]:
    return repo.listar_buses(db)


def obtener_bus(db: Session, id_bus: int) -> Bus:
    bus = repo.obtener_bus(db, id_bus)
    if bus is None:
        raise NoEncontradoError(f"Bus {id_bus} no encontrado")
    return bus


def cambiar_estado_bus(db: Session, id_bus: int, estado: EstadoBus) -> Bus:
    bus = _bus_bloqueado(db, id_bus)
    if estado != EstadoBus.ACTIVO and repo.hay_viajes_pendientes(db, id_bus=id_bus):
        raise ReglaNegocioError("El bus tiene viajes pendientes; reasígnelos antes de sacarlo de servicio")
    bus.cambiar_estado(estado)
    confirmar(db)
    db.refresh(bus)
    return bus


# ==================================================================== Conductor
def registrar_conductor(db: Session, datos: ConductorCrear) -> Conductor:
    if repo.buscar_conductor_por_documento_o_licencia(db, datos.numero_documento, datos.numero_licencia):
        raise ReglaNegocioError("Ya existe un conductor con ese documento o esa licencia")
    conductor = Conductor(**datos.model_dump(), estado=EstadoConductor.ACTIVO)
    repo.guardar(db, conductor)
    confirmar(db)
    db.refresh(conductor)
    return conductor


def listar_conductores(db: Session) -> list[Conductor]:
    return repo.listar_conductores(db)


def obtener_conductor(db: Session, id_conductor: int) -> Conductor:
    conductor = repo.obtener_conductor(db, id_conductor)
    if conductor is None:
        raise NoEncontradoError(f"Conductor {id_conductor} no encontrado")
    return conductor


def actualizar_conductor(db: Session, id_conductor: int, datos: ConductorActualizar) -> Conductor:
    conductor = _conductor_bloqueado(db, id_conductor)
    nuevo_doc = datos.numero_documento if datos.numero_documento != conductor.numero_documento else None
    nueva_lic = datos.numero_licencia if datos.numero_licencia != conductor.numero_licencia else None
    if nuevo_doc is not None or nueva_lic is not None:
        if repo.buscar_conductor_por_documento_o_licencia(db, nuevo_doc, nueva_lic, excluir_id=id_conductor):
            raise ReglaNegocioError("Ya existe otro conductor con ese documento o esa licencia")
    if (
        datos.categoria_licencia is not None
        and datos.categoria_licencia not in CATEGORIAS_PARA_BUS
        and repo.hay_viajes_pendientes(db, id_conductor=id_conductor)
    ):
        raise ReglaNegocioError(
            "No puede cambiar la categoría a C1 mientras el conductor tenga viajes pendientes; reasígnelos primero"
        )
    if datos.fecha_vencimiento_licencia is not None:
        # Que la licencia nueva no deje sin cubrir un viaje que ya tiene asignado.
        for viaje in repo.conductor_en_viajes_pendientes_hasta(db, id_conductor):
            if datos.fecha_vencimiento_licencia < _dia_de_llegada(viaje):
                raise ReglaNegocioError(
                    f"Con esa fecha la licencia vencería antes del viaje {viaje.id_viaje}; reasígnelo primero"
                )
    conductor.actualizar_datos(
        datos.telefono,
        datos.fecha_vencimiento_licencia,
        tipo_documento=datos.tipo_documento,
        numero_documento=datos.numero_documento,
        nombres=datos.nombres,
        apellidos=datos.apellidos,
        numero_licencia=datos.numero_licencia,
        categoria_licencia=datos.categoria_licencia,
    )
    confirmar(db)
    db.refresh(conductor)
    return conductor


def cambiar_estado_conductor(db: Session, id_conductor: int, estado: EstadoConductor) -> Conductor:
    conductor = _conductor_bloqueado(db, id_conductor)
    if estado != EstadoConductor.ACTIVO and repo.hay_viajes_pendientes(db, id_conductor=id_conductor):
        raise ReglaNegocioError("El conductor tiene viajes pendientes; reasígnelos primero")
    conductor.estado = estado
    confirmar(db)
    db.refresh(conductor)
    return conductor


# ======================================================================== Viaje
def programar_viaje(db: Session, datos: ViajeCrear, id_admin_creador: int) -> Viaje:
    ruta = _ruta_bloqueada(db, datos.id_ruta)
    if not ruta.activa:
        raise ReglaNegocioError("No se pueden programar viajes en una ruta inactiva")
    salida = a_utc(datos.fecha_hora_salida)
    if salida <= ahora_utc():
        raise ReglaNegocioError("La fecha y hora de salida debe ser futura")

    viaje = Viaje(
        ruta=ruta,
        id_ruta=ruta.id_ruta,
        id_admin_creador=id_admin_creador,
        fecha_hora_salida=salida,
        precio=datos.precio if datos.precio is not None else ruta.precio_base,
        estado=EstadoViaje.PROGRAMADO,
    )
    viaje.recalcular_llegada()
    if datos.id_bus is not None:
        _asignar_bus(db, viaje, datos.id_bus)
    if datos.id_conductor is not None:
        _asignar_conductor(db, viaje, datos.id_conductor)

    repo.guardar(db, viaje)
    confirmar(db)
    db.refresh(viaje)
    if viaje.bus is not None:
        viaje.capacidad_total = viaje.bus.capacidad
        viaje.cupos_disponibles = viaje.bus.capacidad
    return viaje


def listar_viajes(
    db: Session,
    estado: EstadoViaje | None = None,
    id_ruta: int | None = None,
    limite: int = 100,
    desde: int = 0,
    ventas: VentasDeViaje | None = None,
) -> list[Viaje]:
    viajes = repo.listar_viajes(db, estado, id_ruta, limite, desde)
    if ventas is not None:
        _anotar_cupos(db, viajes, ventas)
    return viajes


def buscar_viajes_disponibles(
    db: Session,
    id_origen: int | None = None,
    id_destino: int | None = None,
    fecha: date | None = None,
    limite: int = 50,
    desde: int = 0,
    ventas: VentasDeViaje | None = None,
) -> list[Viaje]:
    """Lo que ve el cliente al buscar: viajes PROGRAMADOS con bus que todavía no
    han salido. Sin fecha, todos los próximos; con fecha, solo ese día (hora Colombia)."""
    ahora = ahora_utc()
    if fecha is not None:
        if not FECHA_MINIMA_BUSQUEDA <= fecha <= FECHA_MAXIMA_BUSQUEDA:
            return []
        inicio_dia = datetime.combine(fecha, time.min, tzinfo=ZONA_COLOMBIA)
        desde_fecha = max(a_utc(inicio_dia), ahora)
        hasta = a_utc(inicio_dia + timedelta(days=1))
    else:
        desde_fecha = ahora
        hasta = None
    viajes = repo.buscar_viajes(db, id_origen, id_destino, desde_fecha, hasta, limite, desde)
    if ventas is not None:
        _anotar_cupos(db, viajes, ventas)
    return viajes


def obtener_viaje(db: Session, id_viaje: int, ventas: VentasDeViaje | None = None) -> Viaje:
    viaje = repo.obtener_viaje(db, id_viaje)
    if viaje is None:
        raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    if ventas is not None:
        _anotar_cupos(db, [viaje], ventas)
    return viaje


def asignar_bus(db: Session, id_viaje: int, id_bus: int, ventas: VentasDeViaje | None = None) -> Viaje:
    ventas = ventas or VentasNoConectadas()
    viaje = _viaje_bloqueado(db, id_viaje)
    cambia = viaje.id_bus is not None and viaje.id_bus != id_bus
    if cambia and ventas.hay_sillas_vendidas(db, id_viaje):
        # Las sillas vendidas son del bus anterior: cambiarlo dejaría tiquetes
        # apuntando a sillas que no existen en el bus nuevo.
        raise ReglaNegocioError("No se puede cambiar el bus: el viaje ya tiene sillas vendidas o pagos en curso")
    _asignar_bus(db, viaje, id_bus)
    if cambia:
        ventas.al_cambiar_bus(db, id_viaje)  # misma transacción
    confirmar(db)
    db.refresh(viaje)
    _anotar_cupos(db, [viaje], ventas)
    return viaje


def asignar_conductor(
    db: Session, id_viaje: int, id_conductor: int, ventas: VentasDeViaje | None = None
) -> Viaje:
    viaje = _viaje_bloqueado(db, id_viaje)
    _asignar_conductor(db, viaje, id_conductor)
    confirmar(db)
    db.refresh(viaje)
    if ventas is not None:
        _anotar_cupos(db, [viaje], ventas)
    return viaje


def iniciar_viaje(db: Session, id_viaje: int, ventas: VentasDeViaje | None = None) -> Viaje:
    ventas = ventas or VentasNoConectadas()
    viaje = _viaje_bloqueado(db, id_viaje)
    _exigir_estado(viaje, EstadoViaje.PROGRAMADO, "iniciar")
    if viaje.id_bus is None or viaje.id_conductor is None:
        raise ReglaNegocioError("El viaje necesita bus y conductor asignados para iniciar")
    # Pudieron cambiar desde que se asignaron: se revisan otra vez al salir.
    bus = _bus_bloqueado(db, viaje.id_bus)
    if bus.estado != EstadoBus.ACTIVO:
        raise ReglaNegocioError(f"El bus {bus.placa} no está ACTIVO")
    if repo.hay_viaje_en_curso(db, id_bus=bus.id_bus, excluir_id_viaje=viaje.id_viaje):
        raise ReglaNegocioError(f"El bus {bus.placa} ya tiene otro viaje EN_CURSO")
    conductor = _conductor_bloqueado(db, viaje.id_conductor)
    _validar_conductor(conductor, viaje)
    if repo.hay_viaje_en_curso(db, id_conductor=conductor.id_conductor, excluir_id_viaje=viaje.id_viaje):
        raise ReglaNegocioError("El conductor ya tiene otro viaje EN_CURSO")
    viaje.estado = EstadoViaje.EN_CURSO
    ventas.al_iniciar_viaje(db, id_viaje)  # las compras sin pagar vencen (misma transacción)
    confirmar(db)
    db.refresh(viaje)
    _anotar_cupos(db, [viaje], ventas)
    return viaje


def finalizar_viaje(db: Session, id_viaje: int, ventas: VentasDeViaje | None = None) -> Viaje:
    viaje = _viaje_bloqueado(db, id_viaje)
    _exigir_estado(viaje, EstadoViaje.EN_CURSO, "finalizar")
    viaje.estado = EstadoViaje.FINALIZADO
    confirmar(db)
    db.refresh(viaje)
    if ventas is not None:
        _anotar_cupos(db, [viaje], ventas)
    return viaje


def cancelar_viaje(db: Session, id_viaje: int, ventas: VentasDeViaje | None = None) -> Viaje:
    """Cancela el viaje y sus tiquetes en una sola transacción.

    Los reembolsos y correos NO se hacen aquí: el router los programa en
    segundo plano con ``ventas.despues_de_cancelar_viaje`` (así la respuesta
    no espera a la pasarela ni al SMTP por cada comprador).
    """
    ventas = ventas or VentasNoConectadas()
    viaje = _viaje_bloqueado(db, id_viaje)
    _exigir_estado(viaje, EstadoViaje.PROGRAMADO, "cancelar")
    viaje.cancelar()
    ventas.cancelar_tiquetes_del_viaje(db, id_viaje)  # misma transacción
    confirmar(db)
    db.refresh(viaje)
    _anotar_cupos(db, [viaje], ventas)
    return viaje


# ---------------------------------------------------------- funciones privadas
def _exigir_estado(viaje: Viaje, estado: EstadoViaje, accion: str) -> None:
    if viaje.estado != estado:
        raise ReglaNegocioError(f"Solo se puede {accion} un viaje {estado.value} (está {viaje.estado.value})")


def _viaje_bloqueado(db: Session, id_viaje: int) -> Viaje:
    viaje = repo.obtener_viaje_para_actualizar(db, id_viaje)
    if viaje is None:
        raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    return viaje


def _bus_bloqueado(db: Session, id_bus: int) -> Bus:
    bus = repo.obtener_bus_para_actualizar(db, id_bus)
    if bus is None:
        raise NoEncontradoError(f"Bus {id_bus} no encontrado")
    return bus


def _conductor_bloqueado(db: Session, id_conductor: int) -> Conductor:
    conductor = repo.obtener_conductor_para_actualizar(db, id_conductor)
    if conductor is None:
        raise NoEncontradoError(f"Conductor {id_conductor} no encontrado")
    return conductor


def _dia_de_llegada(viaje: Viaje) -> date:
    return a_utc(viaje.fecha_hora_llegada_estimada).astimezone(ZONA_COLOMBIA).date()


def _asignar_bus(db: Session, viaje: Viaje, id_bus: int) -> None:
    _exigir_estado(viaje, EstadoViaje.PROGRAMADO, "asignar bus a")
    # Bloquear el bus: dos viajes que se cruzan no pueden quedarse con él a la vez.
    bus = _bus_bloqueado(db, id_bus)
    if bus.estado != EstadoBus.ACTIVO:
        raise ReglaNegocioError(f"El bus {bus.placa} no está ACTIVO")
    cruces = repo.viajes_que_se_cruzan(
        db, viaje.fecha_hora_salida, viaje.fecha_hora_llegada_estimada,
        id_bus=bus.id_bus, excluir_id_viaje=viaje.id_viaje,
    )
    if cruces:
        raise ReglaNegocioError(f"El bus {bus.placa} ya tiene el viaje {cruces[0].id_viaje} en ese horario")
    viaje.bus = bus
    viaje.id_bus = bus.id_bus


def _validar_conductor(conductor: Conductor, viaje: Viaje) -> None:
    if conductor.estado != EstadoConductor.ACTIVO:
        raise ReglaNegocioError("El conductor no está ACTIVO")
    if not conductor.licencia_vigente(_dia_de_llegada(viaje)):
        raise ReglaNegocioError("La licencia del conductor vence antes de terminar el viaje")
    if conductor.categoria_licencia not in CATEGORIAS_PARA_BUS:
        raise ReglaNegocioError("La licencia del conductor debe ser C2 o C3 para manejar buses")


def _asignar_conductor(db: Session, viaje: Viaje, id_conductor: int) -> None:
    _exigir_estado(viaje, EstadoViaje.PROGRAMADO, "asignar conductor a")
    conductor = _conductor_bloqueado(db, id_conductor)
    _validar_conductor(conductor, viaje)
    cruces = repo.viajes_que_se_cruzan(
        db, viaje.fecha_hora_salida, viaje.fecha_hora_llegada_estimada,
        id_conductor=conductor.id_conductor, excluir_id_viaje=viaje.id_viaje,
    )
    if cruces:
        raise ReglaNegocioError(f"El conductor ya tiene el viaje {cruces[0].id_viaje} en ese horario")
    viaje.conductor = conductor
    viaje.id_conductor = conductor.id_conductor


def _anotar_cupos(db: Session, viajes: list[Viaje], ventas: VentasDeViaje) -> None:
    con_bus = [v for v in viajes if v.bus is not None]
    ocupadas = ventas.ocupadas_por_viaje(db, [v.id_viaje for v in con_bus]) if con_bus else {}
    for viaje in viajes:
        if viaje.bus is None:
            viaje.capacidad_total = None
            viaje.cupos_disponibles = None
        else:
            viaje.capacidad_total = viaje.bus.capacidad
            viaje.cupos_disponibles = max(viaje.bus.capacidad - ocupadas.get(viaje.id_viaje, 0), 0)


# ============================================== API interna para Ventas (central)
# La Central de tiquetes (dominio Ventas) NO debe leer las tablas ni usar el ORM
# de Operación directamente: usa estas funciones que devuelven DTOs inmutables.
@dataclass(frozen=True)
class SillaBusDTO:
    """Representación inmutable de una silla física del bus para Ventas."""

    id_silla: int
    numero: int
    ubicacion: UbicacionSilla


@dataclass(frozen=True)
class ViajeParaVenta:
    """Snapshot inmutable de un viaje para Ventas (sin exponer el ORM)."""

    id_viaje: int
    estado: EstadoViaje
    fecha_hora_salida: datetime
    precio: Decimal
    ruta_activa: bool
    tiene_bus: bool
    capacidad: int
    sillas: tuple[SillaBusDTO, ...] = ()

    def visible_al_publico(self) -> bool:
        return self.estado in ESTADOS_PUBLICOS and self.ruta_activa

    def se_puede_vender(self, momento: datetime | None = None) -> bool:
        momento = momento or ahora_utc()
        return (
            self.estado == EstadoViaje.PROGRAMADO
            and self.tiene_bus
            and a_utc(self.fecha_hora_salida) > a_utc(momento)
        )

    def horas_para_salida(self, momento: datetime) -> Decimal:
        segundos = (a_utc(self.fecha_hora_salida) - a_utc(momento)).total_seconds()
        return (Decimal(segundos) / Decimal(3600)).quantize(Decimal("0.01"), rounding=ROUND_FLOOR)

    def horas_exactas_para_salida(self, momento: datetime) -> Decimal:
        segundos = (a_utc(self.fecha_hora_salida) - a_utc(momento)).total_seconds()
        return Decimal(str(segundos)) / Decimal(3600)


def _a_dto(viaje: Viaje, incluir_sillas: bool = False) -> ViajeParaVenta:
    bus = viaje.bus
    sillas = (
        tuple(SillaBusDTO(id_silla=s.id_silla, numero=s.numero, ubicacion=s.ubicacion) for s in bus.sillas)
        if incluir_sillas and bus is not None
        else ()
    )
    return ViajeParaVenta(
        id_viaje=viaje.id_viaje,
        estado=viaje.estado,
        fecha_hora_salida=viaje.fecha_hora_salida,
        precio=Decimal(viaje.precio),
        ruta_activa=viaje.ruta.activa,
        tiene_bus=bus is not None,
        capacidad=bus.capacidad if bus is not None else 0,
        sillas=sillas,
    )


def obtener_info_viaje(db: Session, id_viaje: int, *, incluir_sillas: bool = False) -> ViajeParaVenta:
    return _a_dto(obtener_viaje(db, id_viaje), incluir_sillas=incluir_sillas)


def obtener_viaje_para_vender(db: Session, id_viaje: int) -> ViajeParaVenta:
    """El viaje con bloqueo COMPARTIDO, para reservar sillas (ver arriba)."""
    viaje = repo.obtener_viaje_para_vender(db, id_viaje)
    if viaje is None:
        raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    return _a_dto(viaje, incluir_sillas=True)


def bloquear_viaje_compartido(db: Session, id_viaje: int) -> ViajeParaVenta | None:
    viaje = repo.obtener_viaje_para_vender(db, id_viaje)
    return _a_dto(viaje) if viaje is not None else None


def viaje_visible_al_publico(viaje: Viaje | ViajeParaVenta) -> bool:
    """Lo que puede consultar un cliente o visitante: viajes PROGRAMADOS o
    EN_CURSO de una ruta activa. Los demás solo los ve el administrador."""
    if isinstance(viaje, ViajeParaVenta):
        return viaje.visible_al_publico()
    return viaje.estado in ESTADOS_PUBLICOS and viaje.ruta.activa


def obtener_sillas_de_viaje(db: Session, id_viaje: int) -> list[SillaBusDTO]:
    """Sillas del bus asignado al viaje como DTOs inmutables."""
    viaje = obtener_viaje(db, id_viaje)
    if viaje.bus is None:
        raise ReglaNegocioError("El viaje todavía no tiene bus asignado")
    return [SillaBusDTO(id_silla=s.id_silla, numero=s.numero, ubicacion=s.ubicacion) for s in viaje.bus.sillas]


def viaje_se_puede_vender(viaje: Viaje | ViajeParaVenta, momento: datetime | None = None) -> bool:
    """True si se pueden vender tiquetes: PROGRAMADO, con bus y aún no ha salido."""
    if isinstance(viaje, ViajeParaVenta):
        return viaje.se_puede_vender(momento)
    momento = momento or ahora_utc()
    return (
        viaje.estado == EstadoViaje.PROGRAMADO
        and viaje.id_bus is not None
        and a_utc(viaje.fecha_hora_salida) > a_utc(momento)
    )
