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
RN-05  Cancelación del cliente: > 24 h 90 %, 2-24 h 50 %, < 2 h 0 % (libera silla).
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
- Cada cliente tiene su propia libreta de pasajeros: nadie se "adueña" de
  una cédula ajena ni puede averiguar a quién pertenece un documento.
- Solo se reserva, modifica o paga una compra de un viaje que sigue a la venta.

Concurrencia: orden de bloqueo viaje -> compras -> sillas (ver
repositories/ventas.py). Las consultas expiran compras con ``SKIP LOCKED``:
si otra petición está trabajando con esa compra, la consulta no espera ni falla.

Los puertos que usan Pagos y Operación están en ``services/ventas_puertos.py``.

Transacciones (docs/TRANSACCIONES.md): la cancelación se confirma PRIMERO y
después se pide el reembolso a Pagos (que habla con la pasarela por fuera de
la transacción). Si el reembolso falla, la cancelación sigue registrada y el
administrador lo puede volver a pedir.
"""

import logging
from collections.abc import Iterable
from datetime import datetime
from decimal import ROUND_FLOOR, Decimal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.core.database import confirmar
from app.core.exceptions import NoEncontradoError, ReglaNegocioError
from app.core.security import UsuarioAutenticado
from app.core.tiempo import ahora_utc
from app.enums import EstadoSilla, EstadoViaje, TipoDocumento
from app.externos.pasarela_pago import PasarelaPago
from app.models.ventas import Cancelacion, Compra, Pasajero, SillaViaje, Tiquete
from app.repositories import ventas as repo
from app.schemas.ventas import CompraCrear, DatosPasajero, PasajerosAsignar
from app.services import operacion as servicio_operacion
from app.services import pagos as servicio_pagos

logger = logging.getLogger(__name__)

MAX_COMPRAS_PENDIENTES = 2


# ============================================================ mapa de sillas
def mapa_de_sillas(db: Session, id_viaje: int, usuario: UsuarioAutenticado | None = None) -> list[dict]:
    """RF-14: sillas del bus con su estado en este viaje (solo lectura).

    Igual que el detalle del viaje: los CANCELADOS, FINALIZADOS o de rutas
    inactivas solo los ve el administrador (al resto: 404).
    """
    ahora = ahora_utc()
    viaje = servicio_operacion.obtener_info_viaje(db, id_viaje, incluir_sillas=True)
    es_admin = usuario is not None and usuario.es_administrador()
    if not es_admin and not viaje.visible_al_publico():
        raise NoEncontradoError(f"Viaje {id_viaje} no encontrado")
    if not viaje.tiene_bus:
        raise ReglaNegocioError("El viaje todavía no tiene bus asignado")
    a_la_venta = viaje.se_puede_vender(ahora)
    sillas_viaje = repo.listar_sillas_de_viaje(db, id_viaje)
    ids_vencidas = list({
        s.id_compra
        for s in sillas_viaje
        if s.estado == EstadoSilla.RESERVADA and s.reserva_vencida(ahora) and s.id_compra is not None
    })
    con_pago = servicio_pagos.compras_con_pago_activo(db, ids_vencidas) if ids_vencidas else set()
    estados = {
        s.id_silla: (EstadoSilla.RESERVADA if s.id_compra in con_pago else s.estado_visible(ahora))
        for s in sillas_viaje
    }

    def estado(id_silla: int) -> EstadoSilla:
        actual = estados.get(id_silla, EstadoSilla.DISPONIBLE)
        # Viaje que ya no se vende: lo que no se vendió se muestra BLOQUEADA.
        if not a_la_venta and actual != EstadoSilla.VENDIDA:
            return EstadoSilla.BLOQUEADA
        return actual

    return [
        {"id_silla": s.id_silla, "numero": s.numero, "ubicacion": s.ubicacion, "estado": estado(s.id_silla)}
        for s in sorted(viaje.sillas, key=lambda s: s.numero)
    ]


# ================================================================== compras
def reservar_sillas(db: Session, datos: CompraCrear, usuario: UsuarioAutenticado) -> Compra:
    """RF-15: crea la compra PENDIENTE_PAGO con las sillas reservadas 10 minutos.

    Orden (ver repositories/ventas.py): candado del usuario -> viaje (compartido)
    -> compras que tienen esas sillas -> sillas.
    """
    ahora = ahora_utc()
    repo.bloquear_reservas_de_usuario(db, usuario.id_usuario)  # A2: el límite no se salta en paralelo
    viaje = servicio_operacion.obtener_viaje_para_vender(db, datos.id_viaje)
    if not viaje.se_puede_vender(ahora):
        raise ReglaNegocioError("Este viaje no está a la venta (ya salió, se canceló o no tiene bus)")
    _limitar_compras_pendientes(db, usuario.id_usuario, ahora)
    id_viaje, precio = viaje.id_viaje, Decimal(viaje.precio)
    sillas_bus = {s.id_silla: s for s in viaje.sillas}
    ajenas = [i for i in datos.ids_silla if i not in sillas_bus]
    if ajenas:
        raise NoEncontradoError(f"La silla {ajenas[0]} no es de este viaje")
    _crear_sillas_del_viaje(db, id_viaje, sillas_bus.values())

    anteriores = repo.bloquear_compras(db, repo.compras_que_retienen_sillas(db, id_viaje, datos.ids_silla))
    sillas = repo.bloquear_sillas(db, id_viaje, datos.ids_silla)
    if len(sillas) != len(datos.ids_silla):
        raise ReglaNegocioError("Alguna de las sillas no se pudo reservar. Actualiza el mapa e inténtalo de nuevo")
    expirar_vencidas(db, anteriores, ahora)

    compra = Compra.iniciar(usuario.id_usuario, ahora)
    db.add(compra)
    for silla in sorted(sillas, key=lambda s: s.numero_silla):
        if silla.estado != EstadoSilla.DISPONIBLE:
            raise ReglaNegocioError(f"La silla {silla.numero_silla} ya no está disponible")
        compra.reservar_silla(silla, precio, ahora)
    repo.guardar(db, compra)
    confirmar(db)
    return repo.obtener_compra(db, compra.id_compra)


def obtener_compra(db: Session, id_compra: int, usuario: UsuarioAutenticado) -> Compra:
    compra = repo.obtener_compra(db, id_compra)
    if compra is None or not _puede_ver(compra, usuario):
        raise NoEncontradoError(f"Compra {id_compra} no encontrada")
    if _expirar_al_consultar(db, [compra]):
        compra = repo.obtener_compra(db, id_compra)
    _anotar_reembolsos(db, [compra])
    return compra


def mis_compras(db: Session, usuario: UsuarioAutenticado, limite: int = 50, desde: int = 0) -> list[Compra]:
    """RF-23: compras del cliente con sus tiquetes y reembolsos (de a ``limite``)."""
    compras = repo.listar_compras_de_usuario(db, usuario.id_usuario, limite, desde)
    if _expirar_al_consultar(db, compras):
        compras = repo.listar_compras_de_usuario(db, usuario.id_usuario, limite, desde)
    _anotar_reembolsos(db, compras)
    return compras


def asignar_pasajeros(db: Session, id_compra: int, datos: PasajerosAsignar, usuario: UsuarioAutenticado) -> Compra:
    """RF-16: un pasajero por tiquete, de la libreta del comprador."""
    ahora = ahora_utc()
    compra = _compra_propia_para_modificar(db, id_compra, usuario, ahora)
    tiquetes = {t.id_tiquete: t for t in compra.tiquetes_activos}
    for dato in datos.pasajeros:
        tiquete = tiquetes.get(dato.id_tiquete)
        if tiquete is None:
            raise NoEncontradoError(f"El tiquete {dato.id_tiquete} no es de esta compra")
        pasajero = _obtener_o_crear_pasajero(db, dato, usuario.id_usuario)
        compra.asignar_pasajero(tiquete, pasajero, ahora)
    repetidos = [t.pasajero for t in compra.tiquetes_activos if t.pasajero is not None]
    if len({id(p) for p in repetidos}) != len(repetidos):
        raise ReglaNegocioError("Un mismo pasajero no puede ocupar dos sillas de la compra")
    confirmar(db)
    return repo.obtener_compra(db, id_compra)


def quitar_tiquete(db: Session, id_compra: int, id_tiquete: int, usuario: UsuarioAutenticado) -> Compra:
    """RF-16: quitar un pasajero libera su silla."""
    ahora = ahora_utc()
    compra = _compra_propia_para_modificar(db, id_compra, usuario, ahora)
    tiquete = next((t for t in compra.tiquetes_activos if t.id_tiquete == id_tiquete), None)
    if tiquete is None:
        raise NoEncontradoError(f"El tiquete {id_tiquete} no es de esta compra")
    compra.quitar_pasajero(tiquete, ahora)
    confirmar(db)
    return repo.obtener_compra(db, id_compra)


def buscar_pasajero(db: Session, tipo: TipoDocumento, numero: str, usuario: UsuarioAutenticado) -> Pasajero:
    """Autocompletar (HU-03): solo de la libreta de este cliente."""
    pasajero = repo.obtener_pasajero(db, usuario.id_usuario, tipo, numero.upper())
    if pasajero is None:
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
        "horas_anticipacion": max(horas, Decimal("0")).quantize(Decimal("0.01"), rounding=ROUND_FLOOR),
        "porcentaje_reembolso": porcentaje,
        "valor_reembolso": Cancelacion.calcular_valor_reembolso(tiquete.valor, porcentaje),
    }


def cancelar_tiquete(db: Session, pasarela: PasarelaPago, id_tiquete: int, usuario: UsuarioAutenticado) -> Cancelacion:
    """RF-24 y RF-25: registra la cancelación, libera la silla y pide el reembolso."""
    ahora = ahora_utc()
    tiquete = _tiquete_propio(db, id_tiquete, usuario)
    servicio_operacion.bloquear_viaje_compartido(db, tiquete.silla_viaje.id_viaje)
    repo.obtener_compra_para_actualizar(db, tiquete.id_compra)  # nadie más la toca mientras tanto
    db.refresh(tiquete)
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
    # 2) Reembolso: Pagos abre sus propias transacciones cortas (si valor > 0).
    if valor > 0:
        pedir_reembolso(db, pasarela, id_compra, id_cancelacion, valor)
    cancelacion = repo.obtener_cancelacion(db, id_cancelacion)
    _anotar_cancelaciones(db, [cancelacion])  # estado real, leído otra vez de Pagos
    return cancelacion


def volver_a_pedir_reembolso(db: Session, pasarela: PasarelaPago, id_cancelacion: int):
    """Solo ADMINISTRADOR: para una cancelación que se quedó SIN reembolso
    (la pasarela no estaba disponible o hubo un error). Si el reembolso existe
    pero quedó FALLIDO, se usa ``POST /pagos/reembolsos/{id}/reintentar``."""
    cancelacion = repo.obtener_cancelacion(db, id_cancelacion)
    if cancelacion is None:
        raise NoEncontradoError(f"Cancelación {id_cancelacion} no encontrada")
    if id_cancelacion in servicio_pagos.estados_de_reembolso(db, [id_cancelacion]):
        raise ReglaNegocioError("Esta cancelación ya tiene un reembolso")
    if cancelacion.valor_reembolso <= 0:
        raise ReglaNegocioError("Esta cancelación no tiene valor a reembolsar")
    id_compra, valor = cancelacion.tiquete.id_compra, Decimal(cancelacion.valor_reembolso)
    reembolso = pedir_reembolso(db, pasarela, id_compra, id_cancelacion, valor, silencioso=False)
    if reembolso is None:
        raise ReglaNegocioError("La compra no tiene un pago aprobado para reembolsar")
    return reembolso


# ====================================================== consulta del admin
def ventas_de_viaje(db: Session, id_viaje: int) -> dict:
    """RF-28: sillas vendidas, recaudo y lista de pasajeros del viaje."""
    viaje = servicio_operacion.obtener_info_viaje(db, id_viaje)
    tiquetes = repo.listar_tiquetes_vendidos_de_viaje(db, id_viaje)
    return {
        "id_viaje": viaje.id_viaje,
        "capacidad": viaje.capacidad,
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


# ============================== funciones que también usan los puertos
def viaje_de_compra_a_la_venta(db: Session, compra: Compra, ahora: datetime) -> bool:
    """¿El viaje de la compra todavía se vende? (no salió, no se canceló...)."""
    if compra.id_viaje is None:
        return False
    return servicio_operacion.obtener_info_viaje(db, compra.id_viaje).se_puede_vender(ahora)


def expirar_vencidas(db: Session, compras: Iterable[Compra], ahora: datetime, sin_esperar_plazo: bool = False) -> int:
    """RN-02 "al pasar", sobre compras YA BLOQUEADAS por quien llama.

    Nunca se expira una compra con un pago PENDIENTE o APROBADO: el cobro
    puede estar en la pasarela. ``sin_esperar_plazo`` se usa cuando el viaje
    sale: vencen todas las compras sin pago, aunque no hayan pasado 10 minutos.
    """
    candidatas = [c for c in compras if c.esta_pendiente() and (sin_esperar_plazo or c.se_puede_expirar(ahora))]
    if not candidatas:
        return 0
    con_pago = servicio_pagos.compras_con_pago_activo(db, [c.id_compra for c in candidatas])
    expiradas = 0
    for compra in candidatas:
        if compra.id_compra not in con_pago:
            compra.expirar()
            expiradas += 1
    if expiradas > 0:
        db.flush()
    return expiradas


def pedir_reembolso(
    db: Session,
    pasarela: PasarelaPago,
    id_compra: int,
    id_cancelacion: int,
    valor: Decimal,
    silencioso: bool = True,
):
    """Pide a Pagos el reembolso de una cancelación YA confirmada.

    ``silencioso``: si algo falla se deja en el log (CONCILIAR) y se sigue,
    porque la cancelación ya quedó registrada. El administrador lo puede
    volver a pedir con ``volver_a_pedir_reembolso``.
    """
    if valor <= 0:
        return None
    id_pago = servicio_pagos.pago_aprobado_de_compra(db, id_compra)
    if id_pago is None:
        logger.critical("CONCILIAR: la cancelación %s no tiene un pago APROBADO para reembolsar", id_cancelacion)
        return None
    try:
        return servicio_pagos.solicitar_reembolso(db, pasarela, id_pago, id_cancelacion, valor)
    except Exception:
        db.rollback()
        if not silencioso:
            raise
        logger.exception("CONCILIAR: no se pudo pedir el reembolso de la cancelación %s", id_cancelacion)
        return None


# ========================================================= funciones privadas
def _puede_ver(compra: Compra, usuario: UsuarioAutenticado) -> bool:
    return usuario.es_administrador() or compra.id_usuario == usuario.id_usuario


def _expirar_al_consultar(db: Session, compras: list[Compra]) -> bool:
    """Expira, al consultar, las compras vencidas que nadie más está usando.

    ``SKIP LOCKED``: si otra petición tiene la compra (la está pagando o
    reservando sus sillas), la consulta no espera ni responde 409. Si aun así
    choca con otro cambio, se deshace y se responde lo que había.
    """
    ahora = ahora_utc()
    vencidas = sorted((c for c in compras if c.se_puede_expirar(ahora)), key=lambda c: c.id_compra)
    if not vencidas:
        return False
    bloqueadas = [b for c in vencidas if (b := repo.bloquear_compra_sin_esperar(db, c.id_compra)) is not None]
    try:
        if expirar_vencidas(db, bloqueadas, ahora) > 0:
            confirmar(db)
            return True
    except StaleDataError:
        db.rollback()
        logger.info("Otra petición cambió las sillas mientras se expiraba; se reintentará en la próxima consulta")
    return False


def _crear_sillas_del_viaje(db: Session, id_viaje: int, sillas_bus: Iterable) -> None:
    """La primera vez que se vende un viaje se copian las sillas del bus.

    Va en un SAVEPOINT: si otra compra las crea al mismo tiempo, el UNIQUE
    (id_viaje, id_silla) rechaza las repetidas, se deshace solo el savepoint y
    se usan las de la otra compra (los bloqueos ya tomados se conservan).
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
        with db.begin_nested():
            db.add_all(nuevas)
    except IntegrityError:
        pass  # las creó otra petición al mismo tiempo


def _limitar_compras_pendientes(db: Session, id_usuario: int, ahora: datetime) -> None:
    """Máximo ``MAX_COMPRAS_PENDIENTES`` compras sin pagar. Las vencidas sin
    pago no cuentan (se expiran solas al pasar). Corre con el candado del usuario."""
    pendientes = repo.listar_compras_pendientes_de_usuario(db, id_usuario)
    con_pago = servicio_pagos.compras_con_pago_activo(db, [c.id_compra for c in pendientes])
    vigentes = [c for c in pendientes if not c.se_puede_expirar(ahora) or c.id_compra in con_pago]
    if len(vigentes) >= MAX_COMPRAS_PENDIENTES:
        raise ReglaNegocioError(
            f"Ya tienes {len(vigentes)} compras sin pagar. Págalas o espera a que venzan (10 minutos)"
        )


def _compra_propia_para_modificar(
    db: Session, id_compra: int, usuario: UsuarioAutenticado, ahora: datetime
) -> Compra:
    compra = repo.obtener_compra_para_actualizar(db, id_compra)
    if compra is None or compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Compra {id_compra} no encontrada")
    if servicio_pagos.compras_con_pago_activo(db, [id_compra]):
        raise ReglaNegocioError("La compra tiene un pago en proceso o aprobado: ya no se puede modificar")
    if compra.esta_pendiente() and not viaje_de_compra_a_la_venta(db, compra, ahora):
        raise ReglaNegocioError("El viaje de esta compra ya no está a la venta")
    return compra


def _obtener_o_crear_pasajero(db: Session, dato: DatosPasajero, id_usuario: int) -> Pasajero:
    """Busca el documento en la libreta del comprador; si no está, lo agrega.

    Si los nombres no coinciden se corrigen (es su propia libreta), salvo que
    ese pasajero ya tenga tiquetes PAGADOS: el nombre de un tiquete emitido no
    se cambia por la puerta de atrás.
    """
    pasajero = repo.obtener_pasajero_para_actualizar(db, id_usuario, dato.tipo_documento, dato.numero_documento)
    if pasajero is not None:
        if not pasajero.tiene_nombre(dato.nombres, dato.apellidos):
            pendientes = repo.ids_compras_pendientes_de_pasajero(db, pasajero.id_pasajero)
            en_pago_activo = bool(pendientes and servicio_pagos.compras_con_pago_activo(db, pendientes))
            if repo.pasajero_tiene_tiquetes_pagados(db, pasajero.id_pasajero) or en_pago_activo:
                raise ReglaNegocioError(
                    "Ya tienes tiquetes pagados o con pago en proceso de ese documento con otros nombres. Revisa los datos"
                )
            pasajero.corregir_nombre(dato.nombres, dato.apellidos)
        return pasajero
    pasajero = Pasajero(
        id_usuario=id_usuario,
        tipo_documento=dato.tipo_documento,
        numero_documento=dato.numero_documento,
        nombres=dato.nombres,
        apellidos=dato.apellidos,
    )
    repo.guardar(db, pasajero)  # si lo creó otra petición al tiempo: IntegrityError -> 409
    return pasajero


def _tiquete_propio(db: Session, id_tiquete: int, usuario: UsuarioAutenticado) -> Tiquete:
    tiquete = repo.obtener_tiquete(db, id_tiquete)
    if tiquete is None or tiquete.compra.id_usuario != usuario.id_usuario:
        raise NoEncontradoError(f"Tiquete {id_tiquete} no encontrado")
    return tiquete


def _horas_y_motivo(db: Session, tiquete: Tiquete, ahora: datetime) -> tuple[Decimal, str | None]:
    viaje = servicio_operacion.obtener_info_viaje(db, tiquete.silla_viaje.id_viaje)
    horas = viaje.horas_exactas_para_salida(ahora)
    if viaje.estado != EstadoViaje.PROGRAMADO:
        return horas, f"El viaje está {viaje.estado.value}: ya no se puede cancelar el tiquete"
    return horas, tiquete.motivo_para_no_cancelar(horas)


def _anotar_cancelaciones(db: Session, cancelaciones: list[Cancelacion]) -> None:
    """Pone en cada cancelación el estado de su reembolso (una sola consulta a Pagos)."""
    estados = servicio_pagos.estados_de_reembolso(db, [c.id_cancelacion for c in cancelaciones])
    for cancelacion in cancelaciones:
        estado = estados.get(cancelacion.id_cancelacion)
        cancelacion.estado_reembolso = estado.value if estado else None


def _anotar_reembolsos(db: Session, compras: list[Compra]) -> None:
    """Para mostrar el estado del reembolso junto a cada cancelación (RF-23)."""
    cancelaciones = [t.cancelacion for c in compras for t in c.tiquetes if t.cancelacion is not None]
    if cancelaciones:
        _anotar_cancelaciones(db, cancelaciones)
