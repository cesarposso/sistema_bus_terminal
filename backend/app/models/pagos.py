"""Modelos SQLAlchemy del dominio Pagos 

- ``Pago``: cada intento de cobro de una compra. Una compra puede tener varios
  pagos (si uno es rechazado se reintenta), pero solo uno APROBADO.
- ``Reembolso``: devolución de dinero de un pago aprobado, originada por una
  cancelación de tiquete (dominio Ventas).

``id_compra`` e ``id_cancelacion`` son REF: ids de otro dominio, guardados sin
llave foránea física para que el dominio se pueda separar como microservicio.
"""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Integer, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.enums import EstadoPago, EstadoReembolso, MetodoPago
from app.core.tiempo import ahora_utc
from app.models.restricciones import columna_enum as _enum, positivo, valor_de_enum


# Un pago "activo" es uno que está en la pasarela (PENDIENTE) o ya cobró (APROBADO).
_PAGO_ACTIVO = text("estado IN ('PENDIENTE', 'APROBADO')")


class Pago(Base):
    __tablename__ = "pagos"
    __table_args__ = (
        positivo("pagos", "valor"),
        valor_de_enum("pagos", "metodo", MetodoPago),
        valor_de_enum("pagos", "estado", EstadoPago),
        # Contra condiciones de carrera: aunque lleguen dos cobros al mismo tiempo,
        # la base solo deja UN pago pendiente o aprobado por compra.
        Index(
            "uq_pagos_compra_activa",
            "id_compra",
            unique=True,
            postgresql_where=_PAGO_ACTIVO,
            sqlite_where=_PAGO_ACTIVO,
        ),
    )

    id_pago: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_compra: Mapped[int] = mapped_column(Integer, index=True)  # REF -> ventas.compras
    # REF -> identidad.usuarios: quién pagó (se toma del token). Con esto cada
    # cliente solo puede ver SUS pagos. Es NULL en pagos creados antes de este cambio.
    id_usuario: Mapped[int | None] = mapped_column(Integer, index=True)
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
    __table_args__ = (
        positivo("reembolsos", "valor"),
        valor_de_enum("reembolsos", "estado", EstadoReembolso),
    )

    id_reembolso: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_pago: Mapped[int] = mapped_column(ForeignKey("pagos.id_pago"), index=True)
    # REF UK -> ventas.cancelaciones. NULL = devolución del pago completo porque la
    # compra ya no se pudo confirmar (ver regla 13 de services/pagos.py).
    id_cancelacion: Mapped[int | None] = mapped_column(Integer, unique=True)
    valor: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    fecha_solicitud: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora_utc)
    fecha_procesado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    estado: Mapped[EstadoReembolso] = mapped_column(_enum(EstadoReembolso), default=EstadoReembolso.PENDIENTE)
    referencia_pasarela: Mapped[str | None] = mapped_column(String(64), unique=True)
    motivo_fallo: Mapped[str | None] = mapped_column(String(255))
    # Cuántas veces se envió a la pasarela. Va en la referencia interna
    # (REEMBOLSO-<id>-<intento>), que la pasarela usa como clave de idempotencia.
    intentos: Mapped[int] = mapped_column(Integer, default=1, server_default="1")

    pago: Mapped[Pago] = relationship(back_populates="reembolsos")

    def marcar_procesado(self, referencia: str) -> None:
        self.estado = EstadoReembolso.PROCESADO
        self.referencia_pasarela = referencia
        self.fecha_procesado = ahora_utc()
        self.motivo_fallo = None

    def marcar_fallido(self, motivo: str) -> None:
        self.estado = EstadoReembolso.FALLIDO
        self.motivo_fallo = motivo
