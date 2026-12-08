"""Pasarela de pago (sistema externo <<external>>).

El servicio de Pagos usa la interfaz ``PasarelaPago``. Así se puede probar con
una pasarela simulada y cambiarla después sin tocar el servicio de pagos.

Idempotencia: cada cobro y cada reembolso lleva una ``referencia_interna``
única (``PAGO-15``, ``REEMBOLSO-3``). Una pasarela real (Wompi, PayU...) la
recibe como clave de idempotencia: si la misma referencia llega dos veces, NO
cobra ni devuelve dos veces. Con ella también se consulta qué pasó cuando la
red se cayó a mitad de camino (``consultar_transaccion``).
"""

import threading
import uuid
from abc import ABC, abstractmethod
from collections import OrderedDict
from dataclasses import dataclass
from decimal import Decimal

from app.core.config import settings
from app.core.exceptions import ServicioNoDisponibleError
from app.enums import MetodoPago


@dataclass(frozen=True)
class RespuestaPasarela:
    """Lo que contestó la pasarela. ``aprobada=False`` es un rechazo DEFINITIVO
    (fondos insuficientes, tarjeta inválida...)."""

    aprobada: bool
    referencia: str | None = None
    codigo_autorizacion: str | None = None
    motivo_rechazo: str | None = None


class PasarelaSinRespuesta(Exception):
    """No se sabe qué pasó: timeout, red caída, error 5xx de la pasarela.

    El cobro o el reembolso PUDO haberse hecho. Por eso NO se trata como
    rechazo: el registro queda PENDIENTE y se concilia con
    ``consultar_transaccion(referencia_interna)``.
    """


class PasarelaPago(ABC):
    @abstractmethod
    def cobrar(self, valor: Decimal, metodo: MetodoPago, referencia_interna: str) -> RespuestaPasarela:
        """Cobra ``valor``. Lanza ``PasarelaSinRespuesta`` si no se sabe el resultado."""

    @abstractmethod
    def reembolsar(self, referencia_pago: str, valor: Decimal, referencia_interna: str) -> RespuestaPasarela:
        """Devuelve ``valor`` del cobro ``referencia_pago``. ``referencia_interna``
        es la clave de idempotencia del reembolso."""

    @abstractmethod
    def consultar_transaccion(self, referencia_interna: str) -> RespuestaPasarela | None:
        """Estado de la operación enviada con ``referencia_interna``.

        ``None`` = la pasarela nunca la recibió (se puede dar por no hecha).
        """


class PasarelaSimulada(PasarelaPago):
    """Pasarela falsa SOLO para desarrollo y demostraciones.

    No cobra dinero de verdad ni verifica firmas. Aprueba todo cobro hasta
    ``limite_aprobacion`` (los mayores, "Fondos insuficientes") y todo reembolso.
    Igual que una real, una referencia interna repetida devuelve la misma
    respuesta sin cobrar de nuevo. ``get_pasarela`` se niega a usarla fuera
    de desarrollo.
    """

    # Solo se recuerdan las últimas transacciones (la memoria tiene techo).
    MAXIMO_TRANSACCIONES = 1000

    def __init__(self, limite_aprobacion: Decimal = Decimal("5000000")) -> None:
        self.limite_aprobacion = limite_aprobacion
        self._transacciones: OrderedDict[str, RespuestaPasarela] = OrderedDict()
        # uvicorn atiende varias peticiones a la vez en hilos distintos.
        self._candado = threading.Lock()

    def _registrar(self, referencia_interna: str, crear) -> RespuestaPasarela:
        with self._candado:
            if referencia_interna in self._transacciones:  # idempotencia
                return self._transacciones[referencia_interna]
            respuesta = crear()
            self._transacciones[referencia_interna] = respuesta
            while len(self._transacciones) > self.MAXIMO_TRANSACCIONES:
                self._transacciones.popitem(last=False)  # se olvida la más vieja
            return respuesta

    def cobrar(self, valor: Decimal, metodo: MetodoPago, referencia_interna: str) -> RespuestaPasarela:
        def crear() -> RespuestaPasarela:
            if valor > self.limite_aprobacion:
                return RespuestaPasarela(aprobada=False, motivo_rechazo="Fondos insuficientes")
            return RespuestaPasarela(
                aprobada=True,
                referencia=f"SIM-{uuid.uuid4().hex[:12].upper()}",
                codigo_autorizacion=uuid.uuid4().hex[:6].upper(),
            )

        return self._registrar(referencia_interna, crear)

    def reembolsar(self, referencia_pago: str, valor: Decimal, referencia_interna: str) -> RespuestaPasarela:
        return self._registrar(
            referencia_interna,
            lambda: RespuestaPasarela(aprobada=True, referencia=f"SIM-RMB-{uuid.uuid4().hex[:10].upper()}"),
        )

    def consultar_transaccion(self, referencia_interna: str) -> RespuestaPasarela | None:
        with self._candado:
            return self._transacciones.get(referencia_interna)


_pasarela = PasarelaSimulada()


def get_pasarela() -> PasarelaPago:
    """Dependencia de FastAPI.

    En producción responde 503 hasta que se configure una pasarela real
    (Wompi, PayU, Mercado Pago...) que confirme cada pago con su webhook firmado.
    """
    if not settings.es_desarrollo and not settings.permitir_pasarela_simulada:
        raise ServicioNoDisponibleError("No hay una pasarela de pago real configurada para este entorno")
    return _pasarela
