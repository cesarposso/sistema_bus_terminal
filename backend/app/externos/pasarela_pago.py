"""Pasarela de pago (sistema externo <<external>>).

usa la interfaz ``PasarelaPago``. Así se puede probar con una pasarela simulada y cambiarla
después sin tocar el servicio de pagos.
"""

import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import Decimal

from app.models.pagos import MetodoPago


@dataclass(frozen=True)
class RespuestaPasarela:
    

    aprobada: bool
    referencia: str | None = None
    codigo_autorizacion: str | None = None
    motivo_rechazo: str | None = None


class PasarelaPago(ABC):
    

    @abstractmethod
    def cobrar(self, valor: Decimal, metodo: MetodoPago, referencia_interna: str) -> RespuestaPasarela:
        """Cobra ``valor`` con el ``metodo`` indicado."""

    @abstractmethod
    def reembolsar(self, referencia_pago: str, valor: Decimal) -> RespuestaPasarela:
        """Devuelve ``valor`` de un cobro aprobado identificado por ``referencia_pago``."""

    @abstractmethod
    def consultar_transaccion(self, referencia: str) -> RespuestaPasarela:
        """Consulta el estado de una transacción en la pasarela."""


class PasarelaSimulada(PasarelaPago):
    """Pasarela falsa para desarrollo y demostraciones.

    Regla de simulación: aprueba todo cobro hasta ``limite_aprobacion`` y rechaza
    los que lo superan con "Fondos insuficientes".
    """

    def __init__(self, limite_aprobacion: Decimal = Decimal("5000000")) -> None:
        self.limite_aprobacion = limite_aprobacion
        self._transacciones: dict[str, RespuestaPasarela] = {}

    def cobrar(self, valor: Decimal, metodo: MetodoPago, referencia_interna: str) -> RespuestaPasarela:
        if valor > self.limite_aprobacion:
            return RespuestaPasarela(aprobada=False, motivo_rechazo="Fondos insuficientes")
        respuesta = RespuestaPasarela(
            aprobada=True,
            referencia=f"SIM-{uuid.uuid4().hex[:12].upper()}",
            codigo_autorizacion=uuid.uuid4().hex[:6].upper(),
        )
        self._transacciones[respuesta.referencia] = respuesta
        return respuesta

    def reembolsar(self, referencia_pago: str, valor: Decimal) -> RespuestaPasarela:
        return RespuestaPasarela(aprobada=True, referencia=f"SIM-RMB-{uuid.uuid4().hex[:10].upper()}")

    def consultar_transaccion(self, referencia: str) -> RespuestaPasarela:
        return self._transacciones.get(
            referencia, RespuestaPasarela(aprobada=False, motivo_rechazo="Transacción no encontrada")
        )


_pasarela = PasarelaSimulada()


def get_pasarela() -> PasarelaPago:
    """Dependencia de FastAPI."""
    return _pasarela
