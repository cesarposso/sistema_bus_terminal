"""Modelos SQLAlchemy del dominio Pagos 

- ``Pago``: cada intento de cobro de una compra. Una compra puede tener varios
  pagos (si uno es rechazado se reintenta), pero solo uno APROBADO.
- ``Reembolso``: devolución de dinero de un pago aprobado, originada por una
  cancelación de tiquete (dominio Ventas).

``id_compra`` e ``id_cancelacion`` son REF: ids de otro dominio, guardados sin
llave foránea física para que el dominio se pueda separar como microservicio.
"""

import enum
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


class MetodoPago(str, enum.Enum):
    TARJETA_CREDITO = "TARJETA_CREDITO"
    TARJETA_DEBITO = "TARJETA_DEBITO"
    PSE = "PSE"
    BILLETERA_DIGITAL = "BILLETERA_DIGITAL"


class EstadoPago(str, enum.Enum):
    PENDIENTE = "PENDIENTE"
    APROBADO = "APROBADO"
    RECHAZADO = "RECHAZADO"


class EstadoReembolso(str, enum.Enum):
    PENDIENTE = "PENDIENTE"
    PROCESADO = "PROCESADO"
    FALLIDO = "FALLIDO"


def _enum(tipo: type[enum.Enum]) -> Enum:
    # native_enum=False -> se guarda como VARCHAR + CHECK; funciona igual en SQLite y PostgreSQL.
    return Enum(tipo, native_enum=False, length=20, validate_strings=True)


class Pago(Base):
    __tablename__ = "pagos"

    id_pago: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_compra: Mapped[int] = mapped_column(Integer, index=True)  # REF -> ventas.compras
    metodo: Mapped[MetodoPago] = mapped_column(_enum(MetodoPago))
    valor: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    fecha_hora: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)
    estado: Mapped[EstadoPago] = mapped_column(_enum(EstadoPago), default=EstadoPago.PENDIENTE)
    referencia_pasarela: Mapped[str | None] = mapped_column(String(64), unique=True)
    codigo_autorizacion: Mapped[str | None] = mapped_column(String(32))
    motivo_rechazo: Mapped[str | None] = mapped_column(String(255))

    reembolsos: Mapped[list["Reembolso"]] = relationship(back_populates="pago", order_by="Reembolso.id_reembolso")

    def esta_aprobado(self) -> bool:
        return self.estado == EstadoPago.APROBADO

    def confirmar(self, referencia: str, codigo_autorizacion: str | None) -> None:
        self.estado = EstadoPago.APROBADO
        self.referencia_pasarela = referencia
        self.codigo_autorizacion = codigo_autorizacion
        self.motivo_rechazo = None

    def rechazar(self, motivo: str) -> None:
        self.estado = EstadoPago.RECHAZADO
        self.motivo_rechazo = motivo

    def total_reembolsado(self) -> Decimal:
        """Suma de reembolsos que restan saldo (pendientes o procesados; los fallidos no cuentan)."""
        return sum(
            (r.valor for r in self.reembolsos if r.estado != EstadoReembolso.FALLIDO),
            start=Decimal("0"),
        )

    def saldo_reembolsable(self) -> Decimal:
        return self.valor - self.total_reembolsado()


class Reembolso(Base):
    __tablename__ = "reembolsos"

    id_reembolso: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_pago: Mapped[int] = mapped_column(ForeignKey("pagos.id_pago"), index=True)
    id_cancelacion: Mapped[int] = mapped_column(Integer, unique=True)  # REF UK -> ventas.cancelaciones
    valor: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    fecha_solicitud: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)
    fecha_procesado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    estado: Mapped[EstadoReembolso] = mapped_column(_enum(EstadoReembolso), default=EstadoReembolso.PENDIENTE)
    referencia_pasarela: Mapped[str | None] = mapped_column(String(64), unique=True)
    motivo_fallo: Mapped[str | None] = mapped_column(String(255))

    pago: Mapped[Pago] = relationship(back_populates="reembolsos")

    def marcar_procesado(self, referencia: str) -> None:
        self.estado = EstadoReembolso.PROCESADO
        self.referencia_pasarela = referencia
        self.fecha_procesado = ahora_utc()
        self.motivo_fallo = None

    def marcar_fallido(self, motivo: str) -> None:
        self.estado = EstadoReembolso.FALLIDO
        self.motivo_fallo = motivo
