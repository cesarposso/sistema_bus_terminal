"""Servicio de notificaciones (<<interface>> ).

Por ahora solo escribe en el log. Cuando se configure un proveedor de correo
(SMTP, SendGrid, etc.) se agrega otra implementación de ``ServicioNotificaciones``.
"""

import logging
from abc import ABC, abstractmethod

logger = logging.getLogger("notificaciones")
# Sin esto el nivel por defecto es WARNING y los "correos" simulados no se ven
# en la terminal de uvicorn (por ejemplo, el enlace para restablecer la contraseña).
if not logger.handlers:
    _consola = logging.StreamHandler()
    _consola.setFormatter(logging.Formatter("CORREO SIMULADO: %(message)s"))
    logger.addHandler(_consola)
    logger.setLevel(logging.INFO)
    logger.propagate = False


class ServicioNotificaciones(ABC):
    @abstractmethod
    def enviar_correo(self, destinatario: str, asunto: str, cuerpo: str) -> None:
        """Envía un correo genérico."""

    def enviar_tiquetes(self, destinatario: str, id_compra: int, codigos_tiquete: list[str]) -> None:
        cuerpo = f"Compra #{id_compra}. Tiquetes: {', '.join(codigos_tiquete)}"
        self.enviar_correo(destinatario, "Tus tiquetes de viaje", cuerpo)

    def enviar_recuperacion(self, destinatario: str, enlace: str) -> None:
        self.enviar_correo(destinatario, "Recupera tu contraseña", f"Usa este enlace: {enlace}")

    def enviar_reembolso(self, destinatario: str, id_reembolso: int, valor: str) -> None:
        self.enviar_correo(destinatario, "Reembolso procesado", f"Reembolso #{id_reembolso} por ${valor}")


class NotificacionesConsola(ServicioNotificaciones):
    """Implementación de desarrollo: no envía nada, solo registra en el log."""

    def __init__(self) -> None:
        self.enviados: list[tuple[str, str, str]] = []

    def enviar_correo(self, destinatario: str, asunto: str, cuerpo: str) -> None:
        self.enviados.append((destinatario, asunto, cuerpo))
        logger.info("Correo a %s | %s | %s", destinatario, asunto, cuerpo)


_notificaciones = NotificacionesConsola()


def get_notificaciones() -> ServicioNotificaciones:
    """Dependencia de FastAPI para inyectar el servicio de notificaciones."""
    return _notificaciones
