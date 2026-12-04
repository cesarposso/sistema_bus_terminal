"""Reglas de negocio del dominio Ventas (central de tiquetes).

Mismo estilo que los otros dominios: funciones de módulo que reciben ``db``,
lanzan errores de ``app.core.exceptions`` y cierran la transacción con
``confirmar(db)``.

Reglas de la ERS:
RN-01  Una compra tiene de 1 a 5 tiquetes, todos del mismo viaje.
RN-02  Las sillas quedan RESERVADAS 10 minutos; si no se paga, la compra EXPIRA
       y las sillas vuelven a DISPONIBLE. Se expira "al pasar": cuando alguien
       mira la compra o quiere esa silla (no hace falta un proceso aparte).
RN-03  Una silla de un viaje solo tiene un tiquete ACTIVO. Si dos personas la
       piden a la vez, gana la primera: ``SELECT ... FOR UPDATE`` + columna
       ``version`` + índice único parcial ``uq_tiquetes_silla_activa``.
RN-04  Solo se vende en viajes PROGRAMADOS, con bus y que no han salido.
RN-05  Cancelación del cliente: >= 48 h 90 %, 24-48 h 70 %, 2-24 h 50 %, < 2 h no.
RN-06  Si la empresa cancela el viaje: 100 % y correo a cada comprador.
RN-10  El valor del tiquete queda fijo al reservar.

Reglas de seguridad:
- El precio nunca viene del cliente; cada cliente solo ve SUS compras y
  tiquetes (un id ajeno responde 404, igual que en Pagos).
- El código del tiquete se genera con ``secrets`` y solo se muestra pagado.
- Mientras una compra tiene un pago en proceso no se le pueden quitar
  pasajeros (cambiaría el total que ya se está cobrando).
- Un cliente no puede tener más de ``MAX_COMPRAS_PENDIENTES`` compras sin
  pagar: así nadie aparta todo el bus con muchas reservas.
- Autocompletar un pasajero por documento solo funciona con pasajeros que
  ya viajaron en compras del mismo cliente (no se filtran datos de terceros).

Transacciones (docs/TRANSACCIONES.md): la cancelación se confirma PRIMERO y
después se pide el reembolso a Pagos (que habla con la pasarela por fuera de
la transacción). Si el reembolso falla, la cancelación sigue registrada y el
administrador lo puede volver a pedir.
"""

import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import confirmar
from app.core.exceptions import NoEncontradoError, ReglaNegocioError
from app.core.security import UsuarioAutenticado
from app.core.tiempo import ahora_utc
from app.enums import EstadoCompra, EstadoSilla, EstadoViaje, TipoDocumento
from app.externos.notificaciones import ServicioNotificaciones, get_notificaciones
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.models.operacion import Silla
from app.models.pagos import Reembolso
from app.models.ventas import Cancelacion, Compra, Pasajero, SillaViaje, Tiquete
from app.repositories import pagos as repo_pagos
from app.repositories import ventas as repo
from app.schemas.ventas import CompraCrear, DatosPasajero, PasajerosAsignar
from app.services import identidad as servicio_identidad
from app.services import operacion as servicio_operacion
from app.services import pagos as servicio_pagos
from app.services.pagos import CompraPorPagar

logger = logging.getLogger(__name__)

MAX_COMPRAS_PENDIENTES = 2


# ============================================================ mapa de sillas
def mapa_de_sillas(db: Session, id_viaje: int) -> list[dict]:
    """RF-14: sillas del bus con su estado en este viaje (solo lectura)."""
    ahora = ahora_utc()
    viaje = servicio_operacion.obtener_viaje(db, id_viaje)
    sillas_bus = servicio_operacion.obtener_sillas_de_viaje(db, id_viaje)  # 409 si no tiene bus
    a_la_venta = servicio_operacion.viaje_se_puede_vender(viaje, ahora)
    estados = {s.id_silla: s.estado_visible(ahora) for s in repo.listar_sillas_de_viaje(db, id_viaje)}

    def estado(id_silla: int) -> EstadoSilla:
        actual = estados.get(id_silla, EstadoSilla.DISPONIBLE)
        # Viaje que ya no se vende: lo que no se vendió se muestra BLOQUEADA.
        if not a_la_venta and actual != EstadoSilla.VENDIDA:
            return EstadoSilla.BLOQUEADA
        return actual

    return [
        {"id_silla": s.id_silla, "numero": s.numero, "ubicacion": s.ubicacion, "estado": estado(s.id_silla)}
        for s in sorted(sillas_bus, key=lambda s: s.numero)
    ]


# ================================================================== compras
def reservar_sillas(db: Session, datos: CompraCrear, usuario: UsuarioAutenticado) -> Compra:
    """RF-15: crea la compra PENDIENTE_PAGO con las sillas reservadas 10 minutos."""
    ahora = ahora_utc()
    viaje = servicio_operacion.obtener_viaje(db, datos.id_viaje)
    if not servicio_operacion.viaje_se_puede_vender(viaje, ahora):
        raise ReglaNegocioError("Este viaje no está a la venta (ya salió, se canceló o no tiene bus)")
    id_viaje, precio = viaje.id_viaje, Decimal(viaje.precio)
    sillas_bus = {s.id_silla: s for s in servicio_operacion.obtener_sillas_de_viaje(db, id_viaje)}
    ajenas = [i for i in datos.ids_silla if i not in sillas_bus]
    if ajenas:
        raise NoEncontradoError(f"La silla {ajenas[0]} no es de este viaje")

    _crear_sillas_del_viaje(db, id_viaje, sillas_bus.values())
    _limitar_compras_pendientes(db, usuario.id_usuario, ahora)

    compra = Compra.iniciar(usuario.id_usuario, ahora)
    db.add(compra)
    for silla in sorted(repo.bloquear_sillas(db, id_viaje, datos.ids_silla), key=lambda s: s.numero_silla):
        if silla.reserva_vencida(ahora):
            _expirar_si_corresponde(db, silla.compra, ahora)
        if silla.estado != EstadoSilla.DISPONIBLE:
            raise ReglaNegocioError(f"La silla {silla.numero_silla} ya no está disponible")
        compra.reservar_silla(silla, precio, ahora)
    repo.guardar(db, compra)
    confirmar(db)
    db.refresh(compra)
    return compra


def obtener_compra(db: Session, id_compra: int, usuario: UsuarioAutenticado) -> Compra:
    compra = repo.obtener_compra(db, id_compra)
    if compra is None or not _puede_ver(compra, usuario):
        raise NoEncontradoError(f"Compra {id_compra} no encontrada")
    if _expirar_si_corresponde(db, compra, ahora_utc()):
        confirmar(db)
    _anotar_reembolsos(db, [compra])
    return compra


def mis_compras(db: Session, usuario: UsuarioAutenticado) -> list[Compra]:
    """RF-23: compras del cliente con sus tiquetes y reembolsos."""
    ahora = ahora_utc()
    compras = repo.listar_compras_de_usuario(db, usuario.id_usuario)
    if any([_expirar_si_corresponde(db, c, ahora) for c in compras]):
        confirmar(db)
    _anotar_reembolsos(db, compras)
    return compras


def asignar_pasajeros(db: Session, id_compra: int, datos: PasajerosAsignar, usuario: UsuarioAutenticado) -> Compra:
    """RF-16: un pasajero por tiquete. Si el documento ya existe, se reutiliza."""
    ahora = ahora_utc()
    compra = _compra_propia_para_modificar(db, id_compra, usuario)
    tiquetes = {t.id_tiquete: t for t in compra.tiquetes_activos}
    for dato in datos.pasajeros:
        tiquete = tiquetes.get(dato.id_tiquete)
        if tiquete is None:
            raise NoEncontradoError(f"El tiquete {dato.id_tiquete} no es de esta compra")
        pasajero = _obtener_o_crear_pasajero(db, dato)
        compra.asignar_pasajero(tiquete, pasajero, ahora)
    repetidos = [t.pasajero for t in compra.tiquetes_activos if t.pasajero is not None]
    if len({id(p) for p in repetidos}) != len(repetidos):
        raise ReglaNegocioError("Un mismo pasajero no puede ocupar dos sillas de la compra")
    confirmar(db)
    db.refresh(compra)
    return compra


def quitar_tiquete(db: Session, id_compra: int, id_tiquete: int, usuario: UsuarioAutenticado) -> Compra:
    """RF-16: quitar un pasajero libera su silla."""
    compra = _compra_propia_para_modificar(db, id_compra, usuario)
    tiquete = next((t for t in compra.tiquetes_activos if t.id_tiquete == id_tiquete), None)
    if tiquete is None:
        raise NoEncontradoError(f"El tiquete {id_tiquete} no es de esta compra")
    compra.quitar_pasajero(tiquete, ahora_utc())
    confirmar(db)
    db.refresh(compra)
    return compra


def buscar_pasajero(db: Session, tipo: TipoDocumento, numero: str, usuario: UsuarioAutenticado) -> Pasajero:
    """Autocompletar (HU-03): solo pasajeros que ya viajaron con este cliente."""
    pasajero = repo.obtener_pasajero_por_documento(db, tipo, numero.upper())
    if pasajero is None or not repo.pasajero_viajo_con_usuario(db, pasajero.id_pasajero, usuario.id_usuario):
        raise NoEncontradoError("Pasajero no encontrado")
    return pasajero


# ============================================================ cancelaciones
def simular_cancelacion(db: Session, id_tiquete: int, usuario: UsuarioAutenticado) -> dict:
    """RF-24: porcentaje y valor a devolver, SIN cancelar nada."""
    tiquete = _tiquete_propio(db, id_tiquete, usuario)
    horas, motivo = _horas_y_motivo(db, tiquete, ahora_utc())
    porcentaje = Decimal("0") if motivo else Cancelacion.obtener_porcentaje(horas)
    return {
        "id_tiquete": tiquete.id_tiquete,
        "puede_cancelarse": motivo is None,
        "motivo": motivo,
        "horas_anticipacion": horas,
        "porcentaje_reembolso": porcentaje,
        "valor_reembolso": Cancelacion.calcular_valor_reembolso(tiquete.valor, porcentaje),
    }


def cancelar_tiquete(db: Session, pasarela: PasarelaPago, id_tiquete: int, usuario: UsuarioAutenticado) -> Cancelacion:
    """RF-24 y RF-25: registra la cancelación, libera la silla y pide el reembolso."""
    ahora = ahora_utc()
    tiquete = _tiquete_propio(db, id_tiquete, usuario)
    horas, motivo = _horas_y_motivo(db, tiquete, ahora)
    if motivo:
        raise ReglaNegocioError(motivo)
    cancelacion = tiquete.cancelar(horas, ahora)
    repo.guardar(db, cancelacion)
    id_compra, id_cancelacion = tiquete.id_compra, cancelacion.id_cancelacion
    valor = Decimal(cancelacion.valor_reembolso)
    # 1) La cancelación queda guardada aunque la pasarela falle después.
    #    Si otra petición canceló el mismo tiquete al tiempo, el UNIQUE de
    #    id_tiquete (o la versión de la silla) hace fallar este commit -> 409.
    confirmar(db)
    # 2) Reembolso: Pagos abre sus propias transacciones cortas.
    reembolso = _pedir_reembolso(db, pasarela, id_compra, id_cancelacion, valor)
    estado_reembolso = reembolso.estado.value if reembolso else None
    cancelacion = db.get(Cancelacion, id_cancelacion)
    cancelacion.estado_reembolso = estado_reembolso
    return cancelacion


def volver_a_pedir_reembolso(db: Session, pasarela: PasarelaPago, id_cancelacion: int) -> Reembolso:
    """Solo ADMINISTRADOR: para una cancelación que se quedó SIN reembolso
    (la pasarela no estaba disponible o hubo un error). Si el reembolso existe
    pero quedó FALLIDO, se usa ``POST /pagos/reembolsos/{id}/reintentar``."""
    cancelacion = db.get(Cancelacion, id_cancelacion)
    if cancelacion is None:
        raise NoEncontradoError(f"Cancelación {id_cancelacion} no encontrada")
    if repo_pagos.obtener_reembolso_por_cancelacion(db, id_cancelacion):
        raise ReglaNegocioError("Esta cancelación ya tiene un reembolso")
    if cancelacion.valor_reembolso <= 0:
        raise ReglaNegocioError("Esta cancelación no tiene valor a reembolsar")
    id_compra, valor = cancelacion.tiquete.id_compra, Decimal(cancelacion.valor_reembolso)
    reembolso = _pedir_reembolso(db, pasarela, id_compra, id_cancelacion, valor, silencioso=False)
    if reembolso is None:
        raise ReglaNegocioError("La compra no tiene un pago aprobado para reembolsar")
    return reembolso


# ====================================================== consulta del admin
def ventas_de_viaje(db: Session, id_viaje: int) -> dict:
    """RF-28: sillas vendidas, recaudo y lista de pasajeros del viaje."""
    viaje = servicio_operacion.obtener_viaje(db, id_viaje)
    tiquetes = repo.listar_tiquetes_vendidos_de_viaje(db, id_viaje)
    return {
        "id_viaje": viaje.id_viaje,
        "capacidad": len(viaje.bus.sillas) if viaje.bus is not None else 0,
        "sillas_vendidas": len(tiquetes),
        "recaudo": sum((t.valor for t in tiquetes), Decimal("0")),
        "pasajeros": [
            {
                "numero_silla": t.numero_silla,
                "codigo": t.codigo,
                "valor": t.valor,
                "tipo_documento": t.pasajero.tipo_documento,
                "numero_documento": t.pasajero.numero_documento,
                "nombres": t.pasajero.nombres,
                "apellidos": t.pasajero.apellidos,
            }
            for t in tiquetes
            if t.pasajero is not None
        ],
    }


# ====================================================== puerto para Pagos
class ComprasDeVentas:
    """Implementa ``services.pagos.ConsultaCompras``: lo que Pagos le pregunta
    a Ventas. Se conecta en ``main.py`` con ``pagos.configurar_compras``."""

    def __init__(self, notificaciones: Callable[[], ServicioNotificaciones] = get_notificaciones) -> None:
        self._notificaciones = notificaciones

    def obtener_compra(self, db: Session, id_compra: int) -> CompraPorPagar | None:
        compra = repo.obtener_compra(db, id_compra)
        if compra is None:
            return None
        return CompraPorPagar(
            id_compra=compra.id_compra,
            id_usuario=compra.id_usuario,
            total=compra.calcular_total(),
            pendiente_de_pago=compra.puede_pagarse(ahora_utc()),
        )

    def confirmar_compra(self, db: Session, id_compra: int, valor_pagado: Decimal) -> bool:
        """RF-20/RF-21. Corre DENTRO de la transacción en la que Pagos guarda el
        pago APROBADO: o quedan las dos cosas o ninguna. Devuelve False si la
        compra ya no se puede confirmar (Pagos lo deja en el log para conciliar)."""
        compra = repo.obtener_compra_para_actualizar(db, id_compra)
        if compra is None or not compra.esta_pendiente() or not compra.tiquetes_activos:
            return False
        if compra.calcular_total() != Decimal(valor_pagado):
            return False  # el total cambió después de empezar el cobro
        if any(t.silla_viaje.compra is not compra for t in compra.tiquetes_activos):
            return False  # alguna silla ya no es de esta compra
        try:
            compra.confirmar(ahora_utc())
        except ReglaNegocioError:
            return False
        return True

    def despues_de_confirmar(self, db: Session, id_compra: int) -> None:
        """RF-22: correo con los tiquetes. Si falla, la compra sigue PAGADA."""
        try:
            compra = repo.obtener_compra(db, id_compra)
            if compra is None or compra.estado != EstadoCompra.PAGADA:
                return
            correo = servicio_identidad.obtener_correo(db, compra.id_usuario)
            if correo:
                codigos = [t.codigo for t in compra.tiquetes_activos]
                self._notificaciones().enviar_tiquetes(correo, compra.id_compra, codigos)
        except Exception:
            logger.exception("No se pudo enviar el correo de la compra %s (la compra sigue PAGADA)", id_compra)


# =================================================== puerto para Operación
@dataclass(frozen=True)
class _CanceladoDelViaje:
    id_usuario: int
    id_compra: int
    id_cancelacion: int
    valor: Decimal
    codigo: str
    por_la_empresa: bool


class TiquetesDeViaje:
    """Implementa ``services.operacion.VentasDeViaje``. Se conecta en
    ``main.py`` con ``operacion.configurar_ventas``."""

    def __init__(
        self,
        pasarela: Callable[[], PasarelaPago] = get_pasarela,
        notificaciones: Callable[[], ServicioNotificaciones] = get_notificaciones,
    ) -> None:
        self._pasarela = pasarela
        self._notificaciones = notificaciones

    def hay_sillas_vendidas(self, db: Session, id_viaje: int) -> bool:
        """Vendidas o con una reserva todavía vigente."""
        ahora = ahora_utc()
        return any(
            t.compra.estado == EstadoCompra.PAGADA or not t.compra.se_puede_expirar(ahora)
            for t in repo.listar_tiquetes_activos_de_viaje(db, id_viaje)
        )

    def cancelar_tiquetes_del_viaje(self, db: Session, id_viaje: int) -> None:
        """RN-06, parte 1: dentro de la transacción de Operación, sin commit."""
        ahora = ahora_utc()
        horas = servicio_operacion.obtener_viaje(db, id_viaje).horas_para_salida(ahora)
        for compra in repo.listar_compras_pendientes_de_viaje(db, id_viaje):
            compra.cancelar_por_viaje()
        for tiquete in repo.listar_tiquetes_vendidos_de_viaje(db, id_viaje):
            db.add(tiquete.cancelar_por_viaje(horas, ahora))
        db.flush()

    def despues_de_cancelar_viaje(self, db: Session, id_viaje: int) -> None:
        """RN-06, parte 2 (ya confirmado): reembolsos del 100 % y correos."""
        cancelados = [
            _CanceladoDelViaje(
                id_usuario=c.tiquete.compra.id_usuario,
                id_compra=c.tiquete.id_compra,
                id_cancelacion=c.id_cancelacion,
                valor=Decimal(c.valor_reembolso),
                codigo=c.tiquete.codigo,
                # Un cliente cancela con máximo 90 %: el 100 % solo lo pone la empresa.
                por_la_empresa=c.porcentaje_reembolso == Decimal("100"),
            )
            for c in repo.listar_cancelaciones_de_viaje(db, id_viaje)
        ]
        sin_reembolso = [
            c for c in cancelados
            if c.valor > 0 and repo_pagos.obtener_reembolso_por_cancelacion(db, c.id_cancelacion) is None
        ]
        if sin_reembolso:
            try:
                pasarela = self._pasarela()
            except Exception:
                logger.critical(
                    "CONCILIAR: viaje %s cancelado; no hay pasarela para reembolsar las cancelaciones %s",
                    id_viaje, [c.id_cancelacion for c in sin_reembolso],
                )
            else:
                for c in sin_reembolso:
                    _pedir_reembolso(db, pasarela, c.id_compra, c.id_cancelacion, c.valor)
        self._avisar_compradores(db, id_viaje, [c for c in cancelados if c.por_la_empresa])

    def _avisar_compradores(self, db: Session, id_viaje: int, cancelados: list[_CanceladoDelViaje]) -> None:
        por_usuario: dict[int, list[str]] = {}
        for c in cancelados:
            por_usuario.setdefault(c.id_usuario, []).append(c.codigo)
        for id_usuario, codigos in por_usuario.items():
            try:
                correo = servicio_identidad.obtener_correo(db, id_usuario)
                if correo:
                    self._notificaciones().enviar_correo(
                        correo,
                        "Tu viaje fue cancelado",
                        f"La empresa canceló el viaje #{id_viaje}. Se cancelaron tus tiquetes "
                        f"{', '.join(codigos)} y se te devolverá el 100 % de su valor.",
                    )
            except Exception:
                logger.exception("No se pudo avisar al usuario %s de la cancelación del viaje %s", id_usuario, id_viaje)


# ========================================================= funciones privadas
def _puede_ver(compra: Compra, usuario: UsuarioAutenticado) -> bool:
    return usuario.es_administrador() or compra.id_usuario == usuario.id_usuario


def _tiene_pago_activo(db: Session, id_compra: int) -> bool:
    return repo_pagos.obtener_pago_activo_de_compra(db, id_compra) is not None


def _expirar_si_corresponde(db: Session, compra: Compra | None, ahora: datetime) -> bool:
    """RN-02 "al pasar". No se expira si hay un pago en la pasarela o ya aprobado."""
    if compra is None or not compra.se_puede_expirar(ahora) or _tiene_pago_activo(db, compra.id_compra):
        return False
    compra.expirar()
    db.flush()
    return True


def _crear_sillas_del_viaje(db: Session, id_viaje: int, sillas_bus: Iterable[Silla]) -> None:
    """La primera vez que se vende un viaje se copian las sillas del bus.

    Se confirma aparte: si otra compra las crea al mismo tiempo, el UNIQUE
    (id_viaje, id_silla) rechaza las repetidas y simplemente se usan las suyas.
    """
    existentes = {s.id_silla for s in repo.listar_sillas_de_viaje(db, id_viaje)}
    nuevas = [
        SillaViaje(id_viaje=id_viaje, id_silla=s.id_silla, numero_silla=s.numero, estado=EstadoSilla.DISPONIBLE)
        for s in sillas_bus
        if s.id_silla not in existentes
    ]
    if not nuevas:
        return
    try:
        db.add_all(nuevas)
        confirmar(db)
    except IntegrityError:
        pass  # confirmar() ya hizo rollback: las creó otra petición al mismo tiempo


def _limitar_compras_pendientes(db: Session, id_usuario: int, ahora: datetime) -> None:
    pendientes = [
        c for c in repo.listar_compras_pendientes_de_usuario(db, id_usuario)
        if not _expirar_si_corresponde(db, c, ahora)
    ]
    if len(pendientes) >= MAX_COMPRAS_PENDIENTES:
        raise ReglaNegocioError(
            f"Ya tienes {len(pendientes)} compras sin pagar. Págalas o espera a que venzan (10 minutos)"
        )


def _compra_propia_para_modificar(db: Session, id_compra: int, usuario: UsuarioAutenticado) -> Compra:
    compra = repo.obtener_compra_para_actualizar(db, id_compra)
    if compra is None or compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Compra {id_compra} no encontrada")
    if _tiene_pago_activo(db, id_compra):
        raise ReglaNegocioError("La compra tiene un pago en proceso o aprobado: ya no se puede modificar")
    return compra


def _obtener_o_crear_pasajero(db: Session, dato: DatosPasajero) -> Pasajero:
    pasajero = repo.obtener_pasajero_por_documento(db, dato.tipo_documento, dato.numero_documento)
    if pasajero is not None:
        if not pasajero.tiene_nombre(dato.nombres, dato.apellidos):
            raise ReglaNegocioError("Ese documento ya está registrado con otros nombres. Revisa los datos")
        return pasajero
    pasajero = Pasajero(
        tipo_documento=dato.tipo_documento,
        numero_documento=dato.numero_documento,
        nombres=dato.nombres,
        apellidos=dato.apellidos,
    )
    repo.guardar(db, pasajero)  # si otro lo creó al tiempo: IntegrityError -> 409
    return pasajero


def _tiquete_propio(db: Session, id_tiquete: int, usuario: UsuarioAutenticado) -> Tiquete:
    tiquete = repo.obtener_tiquete(db, id_tiquete)
    if tiquete is None or tiquete.compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Tiquete {id_tiquete} no encontrado")
    return tiquete


def _horas_y_motivo(db: Session, tiquete: Tiquete, ahora: datetime) -> tuple[Decimal, str | None]:
    viaje = servicio_operacion.obtener_viaje(db, tiquete.silla_viaje.id_viaje)
    horas = viaje.horas_para_salida(ahora)
    if viaje.estado != EstadoViaje.PROGRAMADO:
        return horas, f"El viaje está {viaje.estado.value}: ya no se puede cancelar el tiquete"
    return horas, tiquete.motivo_para_no_cancelar(horas)


def _pedir_reembolso(
    db: Session,
    pasarela: PasarelaPago,
    id_compra: int,
    id_cancelacion: int,
    valor: Decimal,
    silencioso: bool = True,
) -> Reembolso | None:
    """Pide a Pagos el reembolso de una cancelación YA confirmada.

    ``silencioso``: si algo falla se deja en el log (CONCILIAR) y se sigue,
    porque la cancelación ya quedó registrada. El administrador lo puede
    volver a pedir con ``volver_a_pedir_reembolso``.
    """
    if valor <= 0:
        return None
    pago = repo_pagos.obtener_pago_activo_de_compra(db, id_compra)
    if pago is None or not pago.esta_aprobado():
        logger.critical("CONCILIAR: la cancelación %s no tiene un pago APROBADO para reembolsar", id_cancelacion)
        return None
    try:
        return servicio_pagos.solicitar_reembolso(db, pasarela, pago.id_pago, id_cancelacion, valor)
    except Exception:
        db.rollback()
        if not silencioso:
            raise
        logger.exception("CONCILIAR: no se pudo pedir el reembolso de la cancelación %s", id_cancelacion)
        return None


def _anotar_reembolsos(db: Session, compras: list[Compra]) -> None:
    """Para mostrar el estado del reembolso junto a cada cancelación (RF-23)."""
    for compra in compras:
        for tiquete in compra.tiquetes:
            if tiquete.cancelacion is not None:
                reembolso = repo_pagos.obtener_reembolso_por_cancelacion(db, tiquete.cancelacion.id_cancelacion)
                tiquete.cancelacion.estado_reembolso = reembolso.estado.value if reembolso else None
