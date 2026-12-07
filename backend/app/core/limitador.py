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
from collections import OrderedDict, deque
from threading import Lock

from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings
from app.core.security import UsuarioAutenticado

MENSAJE_429 = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo."
# Máximo de claves (IPs, correos, usuarios) que se recuerdan. Si llegan más, se
# olvida la que lleva más tiempo sin moverse (LRU). Así la memoria tiene techo
# aunque alguien mande peticiones desde miles de IPs distintas.
MAXIMO_CLAVES = 10_000


class LimitadorIntentos:
    def __init__(self, maximo_claves: int = MAXIMO_CLAVES) -> None:
        self._intentos: OrderedDict[str, deque[float]] = OrderedDict()
        self._maximo_claves = maximo_claves
        self._candado = Lock()

    @staticmethod
    def _quitar_viejos(cola: deque[float], ventana_seg: int, ahora: float) -> None:
        while cola and cola[0] <= ahora - ventana_seg:
            cola.popleft()

    def registrar(self, clave: str, maximo: int, ventana_seg: int) -> bool:
        """Cuenta un intento. Devuelve False si ya se pasó del máximo."""
        ahora = time.monotonic()
        with self._candado:
            cola = self._intentos.get(clave)
            if cola is None:
                cola = self._intentos[clave] = deque()
                if len(self._intentos) > self._maximo_claves:
                    self._intentos.popitem(last=False)  # la menos usada
            else:
                self._intentos.move_to_end(clave)
            self._quitar_viejos(cola, ventana_seg, ahora)
            if len(cola) >= maximo:
                return False
            cola.append(ahora)
            return True

    def excedido(self, clave: str, maximo: int, ventana_seg: int) -> bool:
        """True si la clave ya agotó sus intentos. Solo consulta: no crea la clave."""
        with self._candado:
            cola = self._intentos.get(clave)
            if cola is None:
                return False
            self._quitar_viejos(cola, ventana_seg, time.monotonic())
            if not cola:
                self._intentos.pop(clave, None)
                return False
            if len(cola) >= maximo:
                self._intentos.move_to_end(clave)
                return True
            return False

    def olvidar(self, clave: str) -> None:
        with self._candado:
            self._intentos.pop(clave, None)

    def olvidar_con_sufijo(self, sufijo: str) -> None:
        """Olvida todas las claves que terminan en ``sufijo`` (p. ej. ``:<correo>``)."""
        with self._candado:
            for clave in [c for c in self._intentos if c.endswith(sufijo)]:
                del self._intentos[clave]

    def reiniciar(self) -> None:
        with self._candado:
            self._intentos.clear()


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


def limitar_por_usuario(nombre: str, maximo: int, ventana_seg: int):
    """Como ``limitar_por_ip``, pero cuenta por USUARIO y después de autenticar.

    Va como parámetro del endpoint (``_: None = limitar_por_usuario(...)``).
    Así las peticiones sin token (401) no gastan el cupo de nadie, y varios
    estudiantes detrás de la misma IP (NAT de la universidad) no se bloquean
    entre ellos.
    """
    from app.core.dependencies import usuario_actual  # evita import circular

    def _dependencia(usuario: UsuarioAutenticado = Depends(usuario_actual)) -> UsuarioAutenticado:
        if settings.limitar_intentos and not limitador.registrar(
            f"{nombre}:usuario:{usuario.id_usuario}", maximo, ventana_seg
        ):
            raise error_429(ventana_seg)
        return usuario

    return Depends(_dependencia)
