"""Servicio de notificaciones (<<interface>>).

- ``NotificacionesConsola``: SOLO para desarrollo. No envía nada; escribe un
  resumen en la terminal con los tokens tapados (``token=***``).
- ``NotificacionesSMTP``: correo real. Es obligatoria fuera de desarrollo
  (``validar_configuracion`` no deja arrancar la API sin ``SMTP_HOST``).
"""

import logging
import re
import smtplib
from abc import ABC, abstractmethod
from collections import deque
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("notificaciones")
# Sin esto el nivel por defecto es WARNING y los "correos" simulados no se ven
# en la terminal de uvicorn.
if not logger.handlers:
    _consola = logging.StreamHandler()
    _consola.setFormatter(logging.Formatter("CORREO SIMULADO: %(message)s"))
    logger.addHandler(_consola)
    logger.setLevel(logging.INFO)
    logger.propagate = False

# Cualquier "token=<valor>" (enlace de recuperación) se tapa antes de escribirlo.
_TOKEN_EN_TEXTO = re.compile(r"(token=)[^\s&]+", re.IGNORECASE)


def ocultar_tokens(texto: str) -> str:
    return _TOKEN_EN_TEXTO.sub(r"\1***", texto)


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
    """Implementación de DESARROLLO: no envía nada.

    - En la terminal el token sale tapado, salvo que se active
      ``MOSTRAR_ENLACES_EN_CONSOLA=true`` (y solo funciona con ENTORNO=desarrollo).
    - ``enviados`` guarda solo los últimos ``MAXIMO_GUARDADOS`` correos (las
      pruebas lo leen); antes crecía sin límite y podía agotar la memoria.
    """

    MAXIMO_GUARDADOS = 50

    def __init__(self) -> None:
        self.enviados: deque[tuple[str, str, str]] = deque(maxlen=self.MAXIMO_GUARDADOS)

    def enviar_correo(self, destinatario: str, asunto: str, cuerpo: str) -> None:
        self.enviados.append((destinatario, asunto, cuerpo))
        mostrar = settings.es_desarrollo and settings.mostrar_enlaces_en_consola
        logger.info("Correo a %s | %s | %s", destinatario, asunto, cuerpo if mostrar else ocultar_tokens(cuerpo))


class NotificacionesSMTP(ServicioNotificaciones):
    """Envía correos reales por SMTP con STARTTLS (Gmail, Outlook, SendGrid...)."""

    def enviar_correo(self, destinatario: str, asunto: str, cuerpo: str) -> None:
        mensaje = EmailMessage()
        mensaje["From"] = settings.smtp_remitente
        mensaje["To"] = destinatario
        mensaje["Subject"] = asunto
        mensaje.set_content(cuerpo)
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_puerto, timeout=10) as servidor:
                servidor.starttls()
                if settings.smtp_usuario:
                    servidor.login(settings.smtp_usuario, settings.smtp_clave)
                servidor.send_message(mensaje)
        except (smtplib.SMTPException, OSError):
            # Nunca se registra el cuerpo: puede llevar el token de recuperación.
            logger.exception("No se pudo enviar el correo '%s' a %s", asunto, destinatario)


_consola: NotificacionesConsola | None = None


def get_notificaciones() -> ServicioNotificaciones:
    """Dependencia de FastAPI: SMTP si está configurado; consola solo en desarrollo."""
    global _consola
    if settings.smtp_host:
        return NotificacionesSMTP()
    if not settings.es_desarrollo:
        # validar_configuracion() ya lo impide al arrancar; esto es una segunda barrera.
        raise RuntimeError("No hay proveedor de correo configurado (SMTP_HOST) fuera de desarrollo")
    if _consola is None:
        _consola = NotificacionesConsola()
    return _consola
