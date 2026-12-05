"""Límite de intentos (rate limiting) para los endpoints de autenticación.

Sin esto, alguien puede probar millones de contraseñas en ``/auth/login`` o
tumbar el servidor pidiendo registros (cada contraseña se procesa con Argon2,
que a propósito gasta mucha CPU).

Funciona con una "ventana deslizante" en memoria: por cada clave (por ejemplo,
``login:<ip>``) se guardan las horas de los últimos intentos y se rechaza con
HTTP 429 si en la ventana ya hay ``maximo`` intentos.

Limitación conocida: la memoria es de UN proceso. Si en producción se corre con
varios workers o varias máquinas, hay que mover esto a Redis o al proxy/WAF
(Nginx ``limit_req``, Cloudflare, etc.). Detrás de un proxy, ``request.client``
es la IP del proxy: allí hay que configurar ``--forwarded-allow-ips`` en uvicorn.
"""

import time
from collections import deque
from threading import Lock

from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

MENSAJE_429 = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo."


class LimitadorIntentos:
    def __init__(self) -> None:
        self._intentos: dict[str, deque[float]] = {}
        self._candado = Lock()

    def _vigentes(self, clave: str, ventana_seg: int, ahora: float) -> deque[float]:
        cola = self._intentos.setdefault(clave, deque())
        while cola and cola[0] <= ahora - ventana_seg:
            cola.popleft()
        return cola

    def registrar(self, clave: str, maximo: int, ventana_seg: int) -> bool:
        """Cuenta un intento. Devuelve False si ya se pasó del máximo."""
        ahora = time.monotonic()
        with self._candado:
            self._limpiar_si_crece(ahora)
            cola = self._vigentes(clave, ventana_seg, ahora)
            if len(cola) >= maximo:
                return False
            cola.append(ahora)
            return True

    def excedido(self, clave: str, maximo: int, ventana_seg: int) -> bool:
        """True si la clave ya agotó sus intentos (no cuenta uno nuevo)."""
        with self._candado:
            return len(self._vigentes(clave, ventana_seg, time.monotonic())) >= maximo

    def olvidar(self, clave: str) -> None:
        with self._candado:
            self._intentos.pop(clave, None)

    def reiniciar(self) -> None:
        with self._candado:
            self._intentos.clear()

    def _limpiar_si_crece(self, ahora: float, tope: int = 10_000, ventana_max: int = 3600) -> None:
        # Evita que la memoria crezca sin fin con miles de IPs distintas.
        if len(self._intentos) > tope:
            for clave in [c for c, cola in self._intentos.items() if not cola or cola[-1] <= ahora - ventana_max]:
                del self._intentos[clave]


limitador = LimitadorIntentos()


def ip_cliente(request: Request) -> str:
    return request.client.host if request.client else "desconocida"


def error_429(ventana_seg: int) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=MENSAJE_429,
        headers={"Retry-After": str(ventana_seg)},
    )


def limitar_por_ip(nombre: str, maximo: int, ventana_seg: int):
    """Dependencia de FastAPI: ``dependencies=[limitar_por_ip("login", 10, 60)]``."""

    def _dependencia(request: Request) -> None:
        if not settings.limitar_intentos:
            return
        if not limitador.registrar(f"{nombre}:{ip_cliente(request)}", maximo, ventana_seg):
            raise error_429(ventana_seg)

    return Depends(_dependencia)
