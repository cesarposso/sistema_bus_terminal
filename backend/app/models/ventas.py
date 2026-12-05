"""Modelos SQLAlchemy del dominio Reservas y Ventas (central de tiquetes).

Entidades: SillaViaje, Compra, Pasajero, Tiquete, Cancelacion.

``id_viaje``, ``id_silla`` e ``id_usuario`` son REF: ids de otros dominios,
guardados sin llave foránea física para poder separar el dominio como
microservicio. Por eso este módulo NO importa ``Viaje``: el precio y las horas
para la salida llegan como parámetros desde la capa de servicio.

Cómo avanza una compra (ver docs/VENTAS.md):

1. ``POST /compras``: se reservan de 1 a 5 sillas. La compra queda
   PENDIENTE_PAGO por 10 minutos y cada silla tiene ya su tiquete (sin
   pasajero todavía). El valor del tiquete es el precio del viaje en ese
   momento (RN-10).
2. ``PUT /compras/{id}/pasajeros``: se pone un pasajero en cada tiquete.
3. Pagos cobra y, si la pasarela aprueba, llama a ``Compra.confirmar``: la
   compra queda PAGADA y las sillas VENDIDAS.
"""

import secrets
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.exceptions import ReglaNegocioError
from app.core.tiempo import a_utc, ahora_utc
from app.enums import EstadoCompra, EstadoSilla, EstadoTiquete, TipoDocumento
from app.models.restricciones import columna_enum as _enum, positivo, valor_de_enum

# Sin letras ni números que se confundan al dictarlos (0/O, 1/I/L).
_ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
LARGO_CODIGO = 10


def generar_codigo_tiquete() -> str:
    """Código del tiquete con ``secrets`` (no ``uuid``/``random``): no se puede adivinar."""
    return "".join(secrets.choice(_ALFABETO_CODIGO) for _ in range(LARGO_CODIGO))


# ---------------------------------------------------------------------------
# SillaViaje
# ---------------------------------------------------------------------------
class SillaViaje(Base):
    """Estado de una silla del bus EN UN VIAJE. Se crea la primera vez que
    alguien mira o reserva las sillas del viaje (copiando las del bus)."""

    __tablename__ = "sillas_viaje"
    __table_args__ = (
        UniqueConstraint("id_viaje", "id_silla", name="uq_silla_por_viaje"),
        positivo("sillas_viaje", "numero_silla"),
        valor_de_enum("sillas_viaje", "estado", EstadoSilla),
    )

    id_silla_viaje: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_viaje: Mapped[int] = mapped_column(Integer, index=True)  # REF -> operacion.viajes
    id_silla: Mapped[int] = mapped_column(Integer)  # REF -> operacion.sillas
    numero_silla: Mapped[int] = mapped_column(Integer)
    id_compra: Mapped[int | None] = mapped_column(ForeignKey("compras.id_compra"), index=True)
    estado: Mapped[EstadoSilla] = mapped_column(_enum(EstadoSilla), default=EstadoSilla.DISPONIBLE)
    reservada_hasta: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, default=1)

    compra: Mapped["Compra | None"] = relationship(back_populates="sillas_viaje")

    # Bloqueo optimista (RN-03): si dos compras cambian la misma silla a la vez,
    # la segunda en guardar falla con StaleDataError (main.py responde 409).
    # En PostgreSQL además se bloquea con SELECT ... FOR UPDATE (ver repositorio).
    __mapper_args__ = {"version_id_col": version}

    def reserva_vencida(self, ahora: datetime) -> bool:
        """La reserva venció hace más del margen de pago: la silla ya se puede tomar."""
        return (
            self.estado == EstadoSilla.RESERVADA
            and self.reservada_hasta is not None
            and a_utc(self.reservada_hasta) + Compra.MARGEN_PAGO <= a_utc(ahora)
        )

    def esta_disponible(self, ahora: datetime) -> bool:
        return self.estado == EstadoSilla.DISPONIBLE or self.reserva_vencida(ahora)

    def estado_visible(self, ahora: datetime) -> EstadoSilla:
        """Lo que ve el cliente en el mapa: una reserva vencida se ve DISPONIBLE."""
        return EstadoSilla.DISPONIBLE if self.reserva_vencida(ahora) else self.estado

    def reservar(self, compra: "Compra") -> None:
        if self.estado != EstadoSilla.DISPONIBLE:
            raise ReglaNegocioError(f"La silla {self.numero_silla} ya no está disponible")
        self.estado = EstadoSilla.RESERVADA
        self.compra = compra
        self.reservada_hasta = compra.fecha_hora_expiracion

    def confirmar_venta(self) -> None:
        if self.estado != EstadoSilla.RESERVADA:
            raise ReglaNegocioError(f"La silla {self.numero_silla} no está reservada")
        self.estado = EstadoSilla.VENDIDA
        self.reservada_hasta = None

    def liberar(self) -> None:
        self.estado = EstadoSilla.DISPONIBLE
        self.compra = None
        self.reservada_hasta = None


# ---------------------------------------------------------------------------
# Compra
# ---------------------------------------------------------------------------
class Compra(Base):
    __tablename__ = "compras"
    __table_args__ = (
        CheckConstraint("valor_total >= 0", name="ck_compras_valor_total_no_negativo"),
        valor_de_enum("compras", "estado", EstadoCompra),
    )

    # Constantes de clase (NO son columnas).
    MAX_PASAJEROS = 5  # RN-01
    MINUTOS_RESERVA = 10  # RN-02
    # Después de los 10 minutos ya no se puede EMPEZAR a pagar, pero las sillas
    # se guardan 2 minutos más: si el pago ya estaba en la pasarela, termina sin
    # que otro cliente tome las sillas.
    MARGEN_PAGO = timedelta(minutes=2)

    id_compra: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_usuario: Mapped[int] = mapped_column(Integer, index=True)  # REF -> identidad.usuarios
    fecha_hora_creacion: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)
    fecha_hora_expiracion: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valor_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    estado: Mapped[EstadoCompra] = mapped_column(_enum(EstadoCompra), default=EstadoCompra.PENDIENTE_PAGO)

    tiquetes: Mapped[list["Tiquete"]] = relationship(
        back_populates="compra", cascade="all, delete-orphan", order_by="Tiquete.id_tiquete"
    )
    sillas_viaje: Mapped[list[SillaViaje]] = relationship(back_populates="compra")

    @classmethod
    def iniciar(cls, id_usuario: int, ahora: datetime) -> "Compra":
        return cls(
            id_usuario=id_usuario,
            valor_total=Decimal("0"),
            fecha_hora_creacion=ahora,
            fecha_hora_expiracion=ahora + timedelta(minutes=cls.MINUTOS_RESERVA),
            estado=EstadoCompra.PENDIENTE_PAGO,
        )

    # -- consultas -----------------------------------------------------------
    @property
    def tiquetes_activos(self) -> list["Tiquete"]:
        return [t for t in self.tiquetes if t.estado == EstadoTiquete.ACTIVO]

    @property
    def id_viaje(self) -> int | None:
        """Todas las sillas son del mismo viaje (RN-01): se toma de la primera."""
        return self.tiquetes[0].silla_viaje.id_viaje if self.tiquetes else None

    def esta_pendiente(self) -> bool:
        return self.estado == EstadoCompra.PENDIENTE_PAGO

    def esta_vencida(self, ahora: datetime) -> bool:
        """Pasaron los 10 minutos: ya no se puede pagar ni modificar."""
        return a_utc(self.fecha_hora_expiracion) <= a_utc(ahora)

    def se_puede_expirar(self, ahora: datetime) -> bool:
        return self.esta_pendiente() and a_utc(self.fecha_hora_expiracion) + self.MARGEN_PAGO <= a_utc(ahora)

    def faltan_pasajeros(self) -> int:
        return sum(1 for t in self.tiquetes_activos if t.pasajero is None)

    def puede_pagarse(self, ahora: datetime) -> bool:
        return (
            self.esta_pendiente()
            and not self.esta_vencida(ahora)
            and bool(self.tiquetes_activos)
            and self.faltan_pasajeros() == 0
        )

    @property
    def lista_para_pagar(self) -> bool:
        return self.puede_pagarse(ahora_utc())

    def calcular_total(self) -> Decimal:
        return sum((t.valor for t in self.tiquetes_activos), Decimal("0"))

    # -- operaciones ---------------------------------------------------------
    def _exigir_modificable(self, ahora: datetime) -> None:
        if not self.esta_pendiente():
            raise ReglaNegocioError("La compra ya no admite cambios")
        if self.esta_vencida(ahora):
            raise ReglaNegocioError("La reserva de 10 minutos venció. Vuelve a escoger las sillas")

    def reservar_silla(self, silla_viaje: SillaViaje, precio: Decimal, ahora: datetime) -> "Tiquete":
        """Reserva la silla y crea su tiquete (todavía sin pasajero).

        ``precio`` es ``Viaje.precio`` (dominio Operación) y queda fijo en el
        tiquete aunque después cambie el precio del viaje (RN-10).
        """
        self._exigir_modificable(ahora)
        if len(self.tiquetes_activos) >= self.MAX_PASAJEROS:
            raise ReglaNegocioError(f"Máximo {self.MAX_PASAJEROS} pasajeros por compra")
        if self.id_viaje is not None and silla_viaje.id_viaje != self.id_viaje:
            raise ReglaNegocioError("Todos los pasajeros deben viajar en el mismo viaje")
        silla_viaje.reservar(self)
        tiquete = Tiquete(
            silla_viaje=silla_viaje,
            valor=precio,
            estado=EstadoTiquete.ACTIVO,
            fecha_emision=ahora,
            codigo=generar_codigo_tiquete(),
        )
        self.tiquetes.append(tiquete)
        self.valor_total = self.calcular_total()
        return tiquete

    def asignar_pasajero(self, tiquete: "Tiquete", pasajero: "Pasajero", ahora: datetime) -> None:
        self._exigir_modificable(ahora)
        if tiquete not in self.tiquetes_activos:
            raise ReglaNegocioError("El tiquete no pertenece a esta compra")
        tiquete.pasajero = pasajero

    def quitar_pasajero(self, tiquete: "Tiquete", ahora: datetime) -> None:
        """Quita el tiquete y libera su silla. Si era el último, la compra se cancela."""
        self._exigir_modificable(ahora)
        if tiquete not in self.tiquetes_activos:
            raise ReglaNegocioError("El tiquete no pertenece a esta compra")
        tiquete.silla_viaje.liberar()
        self.tiquetes.remove(tiquete)  # delete-orphan: el tiquete se borra
        self.valor_total = self.calcular_total()
        if not self.tiquetes:
            self.estado = EstadoCompra.CANCELADA

    def confirmar(self, ahora: datetime) -> None:
        """Pagos informa un pago APROBADO: se emiten los tiquetes (RF-21)."""
        if not self.esta_pendiente():
            raise ReglaNegocioError("Solo se puede confirmar una compra pendiente de pago")
        if not self.tiquetes_activos or self.faltan_pasajeros():
            raise ReglaNegocioError("La compra no tiene todos los datos de pasajeros")
        for tiquete in self.tiquetes_activos:
            tiquete.silla_viaje.confirmar_venta()
            tiquete.fecha_emision = ahora
        self.estado = EstadoCompra.PAGADA

    def expirar(self) -> None:
        """No se pagó a tiempo (RN-02): se liberan las sillas."""
        self._cerrar_sin_pago(EstadoCompra.EXPIRADA)

    def cancelar_por_viaje(self) -> None:
        """La empresa canceló el viaje antes de que esta compra se pagara."""
        self._cerrar_sin_pago(EstadoCompra.CANCELADA)

    def cancelar_sin_confirmar(self) -> None:
        """Pagos cobró pero la compra ya no era válida (el viaje salió o se
        canceló, venció la reserva...). Se cierra y Pagos devuelve el dinero."""
        self._cerrar_sin_pago(EstadoCompra.CANCELADA)

    def _cerrar_sin_pago(self, estado: EstadoCompra) -> None:
        if not self.esta_pendiente():
            return
        for tiquete in self.tiquetes_activos:
            # Solo se suelta la silla si todavía es de esta compra.
            if tiquete.silla_viaje.compra is self:
                tiquete.silla_viaje.liberar()
            tiquete.estado = EstadoTiquete.CANCELADO
        self.estado = estado


# ---------------------------------------------------------------------------
# Pasajero
# ---------------------------------------------------------------------------
class Pasajero(Base):
    """Pasajero de la libreta de UN comprador.

    Cada cliente tiene su propia lista de pasajeros (``id_usuario``). Antes la
    tabla era global: el primero que registraba una cédula "se adueñaba" de
    ella (otro cliente ya no podía poner otro nombre) y, probando nombres, se
    podía averiguar a quién pertenecía un documento.
    """

    __tablename__ = "pasajeros"
    __table_args__ = (
        UniqueConstraint("id_usuario", "tipo_documento", "numero_documento", name="uq_pasajero_por_comprador"),
        valor_de_enum("pasajeros", "tipo_documento", TipoDocumento),
    )

    id_pasajero: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_usuario: Mapped[int] = mapped_column(Integer, index=True)  # REF -> identidad.usuarios (el comprador)
    tipo_documento: Mapped[TipoDocumento] = mapped_column(_enum(TipoDocumento))
    numero_documento: Mapped[str] = mapped_column(String(30))
    # 80, igual que en usuarios y conductores.
    nombres: Mapped[str] = mapped_column(String(80))
    apellidos: Mapped[str] = mapped_column(String(80))

    tiquetes: Mapped[list["Tiquete"]] = relationship(back_populates="pasajero")

    def tiene_nombre(self, nombres: str, apellidos: str) -> bool:
        """¿Son los mismos nombres? (sin importar mayúsculas)."""
        return (
            self.nombres.casefold() == nombres.casefold()
            and self.apellidos.casefold() == apellidos.casefold()
        )

    def corregir_nombre(self, nombres: str, apellidos: str) -> None:
        self.nombres = nombres
        self.apellidos = apellidos


# ---------------------------------------------------------------------------
# Tiquete
# ---------------------------------------------------------------------------
# RN-03: una silla de un viaje solo puede tener UN tiquete ACTIVO. Aunque el
# servicio ya lo revisa, el índice único parcial es la última barrera.
_TIQUETE_ACTIVO = text("estado = 'ACTIVO'")


class Tiquete(Base):
    __tablename__ = "tiquetes"
    __table_args__ = (
        positivo("tiquetes", "valor"),
        valor_de_enum("tiquetes", "estado", EstadoTiquete),
        Index(
            "uq_tiquetes_silla_activa",
            "id_silla_viaje",
            unique=True,
            postgresql_where=_TIQUETE_ACTIVO,
            sqlite_where=_TIQUETE_ACTIVO,
        ),
    )

    id_tiquete: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_compra: Mapped[int] = mapped_column(ForeignKey("compras.id_compra"), index=True)
    id_silla_viaje: Mapped[int] = mapped_column(ForeignKey("sillas_viaje.id_silla_viaje"), index=True)
    # NULL mientras el cliente no haya escrito los datos del pasajero.
    id_pasajero: Mapped[int | None] = mapped_column(ForeignKey("pasajeros.id_pasajero"), index=True)
    codigo: Mapped[str] = mapped_column(String(20), unique=True, default=generar_codigo_tiquete)
    valor: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    estado: Mapped[EstadoTiquete] = mapped_column(_enum(EstadoTiquete), default=EstadoTiquete.ACTIVO)
    fecha_emision: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)

    compra: Mapped[Compra] = relationship(back_populates="tiquetes")
    silla_viaje: Mapped[SillaViaje] = relationship()
    pasajero: Mapped[Pasajero | None] = relationship(back_populates="tiquetes")
    cancelacion: Mapped["Cancelacion | None"] = relationship(back_populates="tiquete", uselist=False)

    @property
    def codigo_visible(self) -> str | None:
        """El código sirve para abordar: solo se muestra cuando la compra está PAGADA."""
        return self.codigo if self.compra is not None and self.compra.estado == EstadoCompra.PAGADA else None

    @property
    def numero_silla(self) -> int:
        return self.silla_viaje.numero_silla

    def motivo_para_no_cancelar(self, horas_para_salida: Decimal) -> str | None:
        """None si el cliente puede cancelarlo; si no, el motivo (RN-05)."""
        if self.estado != EstadoTiquete.ACTIVO or self.compra.estado != EstadoCompra.PAGADA:
            return "Solo se puede cancelar un tiquete ACTIVO de una compra pagada"
        if horas_para_salida < Cancelacion.HORAS_MINIMAS:
            return f"No se puede cancelar con menos de {Cancelacion.HORAS_MINIMAS} horas para la salida"
        return None

    def cancelar(self, horas_para_salida: Decimal, ahora: datetime) -> "Cancelacion":
        """Cancelación pedida por el cliente: reembolso según la tabla de RN-05."""
        motivo = self.motivo_para_no_cancelar(horas_para_salida)
        if motivo:
            raise ReglaNegocioError(motivo)
        return self._cancelar(Cancelacion.registrar(self, horas_para_salida, ahora))

    def cancelar_por_viaje(self, horas_para_salida: Decimal, ahora: datetime) -> "Cancelacion":
        """La empresa canceló el viaje: reembolso del 100 % (RN-06)."""
        return self._cancelar(Cancelacion.registrar(self, horas_para_salida, ahora, porcentaje=Decimal("100")))

    def _cancelar(self, cancelacion: "Cancelacion") -> "Cancelacion":
        self.estado = EstadoTiquete.CANCELADO
        self.silla_viaje.liberar()
        return cancelacion


# ---------------------------------------------------------------------------
# Cancelacion
# ---------------------------------------------------------------------------
class Cancelacion(Base):
    __tablename__ = "cancelaciones"
    __table_args__ = (
        CheckConstraint(
            "porcentaje_reembolso >= 0 AND porcentaje_reembolso <= 100",
            name="ck_cancelaciones_porcentaje_rango",
        ),
        CheckConstraint("valor_reembolso >= 0", name="ck_cancelaciones_valor_no_negativo"),
    )

    # RN-05 (propuesta del equipo, falta validarla con el profesor):
    # (horas mínimas de anticipación, % de reembolso). Con menos de 2 h no se cancela.
    HORAS_MINIMAS = Decimal("2")
    TABLA_REEMBOLSO = (
        (Decimal("48"), Decimal("90")),
        (Decimal("24"), Decimal("70")),
        (HORAS_MINIMAS, Decimal("50")),
    )

    id_cancelacion: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_tiquete: Mapped[int] = mapped_column(ForeignKey("tiquetes.id_tiquete"), unique=True)
    fecha_hora: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)
    horas_anticipacion: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    porcentaje_reembolso: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    valor_reembolso: Mapped[Decimal] = mapped_column(Numeric(12, 2))

    tiquete: Mapped[Tiquete] = relationship(back_populates="cancelacion")

    # NO es columna: el servicio la llena con el estado del reembolso en Pagos
    # (PENDIENTE, PROCESADO, FALLIDO) para mostrarlo en la respuesta.
    estado_reembolso = None

    @classmethod
    def registrar(
        cls,
        tiquete: Tiquete,
        horas_anticipacion: Decimal,
        ahora: datetime,
        porcentaje: Decimal | None = None,
    ) -> "Cancelacion":
        """``horas_anticipacion`` viene de ``Viaje.horas_para_salida``: una sola
        fuente de verdad para el cálculo. ``porcentaje`` solo se pasa cuando la
        empresa cancela el viaje (100 %)."""
        # Un viaje que ya debió salir (la empresa lo cancela tarde) daría horas negativas.
        horas_anticipacion = max(horas_anticipacion, Decimal("0"))
        if porcentaje is None:
            porcentaje = cls.obtener_porcentaje(horas_anticipacion)
        return cls(
            tiquete=tiquete,
            fecha_hora=ahora,
            horas_anticipacion=horas_anticipacion,
            porcentaje_reembolso=porcentaje,
            valor_reembolso=cls.calcular_valor_reembolso(tiquete.valor, porcentaje),
        )

    @staticmethod
    def calcular_valor_reembolso(valor_tiquete: Decimal, porcentaje: Decimal) -> Decimal:
        return (Decimal(valor_tiquete) * porcentaje / Decimal("100")).quantize(Decimal("0.01"))

    @classmethod
    def obtener_porcentaje(cls, horas_anticipacion: Decimal) -> Decimal:
        for minimo, porcentaje in cls.TABLA_REEMBOLSO:
            if horas_anticipacion >= minimo:
                return porcentaje
        return Decimal("0")
