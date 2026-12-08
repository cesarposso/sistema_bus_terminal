"""Servicio de notificaciones (<<interface>>).

- ``NotificacionesConsola``: SOLO para desarrollo. No envía nada; escribe un
  resumen en la terminal con los tokens tapados (``token=***``).
- ``NotificacionesSMTP``: correo real. Es obligatoria fuera de desarrollo
  (``validar_configuracion`` no deja arrancar la API sin ``SMTP_HOST``).
"""

import html as html_lib
import logging
import re
import smtplib
import ssl
from abc import ABC, abstractmethod
from collections import deque
from email.message import EmailMessage
from functools import lru_cache
from pathlib import Path

from app.core.config import settings
from app.core.exceptions import ServicioNoDisponibleError

# Dos registros distintos: el de los correos simulados (con su prefijo) y el de
# errores del SMTP real, para que un fallo de producción no salga como
# "CORREO SIMULADO".
logger = logging.getLogger("notificaciones.consola")
logger_smtp = logging.getLogger("notificaciones.smtp")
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


_RUTAS_LOGO = (
    Path(__file__).resolve().with_name("logo-viajando-ya.png"),
    Path(__file__).resolve().parents[3] / "frontend" / "public" / "logo-viajando-ya.png",
)


@lru_cache(maxsize=1)
def _cargar_logo_png() -> bytes | None:
    for ruta in _RUTAS_LOGO:
        try:
            if ruta.is_file():
                return ruta.read_bytes()
        except OSError:
            continue
    return None


def _renderizar_correo_html(
    *,
    titulo: str,
    intro: str,
    nombre: str | None = None,
    detalles: list[tuple[str, str]] | None = None,
    texto_accion: str | None = None,
    texto_boton: str | None = None,
    url_boton: str | None = None,
    enlace_respaldo: str | None = None,
) -> str:
    """Genera un correo HTML limpio y seguro (escapando todo dato variable)."""
    esc = html_lib.escape
    saludo = (
        f"Apreciad@ <strong>{esc(nombre)}</strong>,"
        if nombre
        else "Hola,"
    )
    logo_html = (
        '<img src="cid:logo_viajandoya" width="52" height="52" alt="Viajando Ya" '
        'style="display:block;margin:0 auto 10px auto;border-radius:10px;" />'
        if _cargar_logo_png() is not None
        else ""
    )
    detalles_html = ""
    if detalles:
        filas = "".join(
            f'<tr>'
            f'<td style="padding:5px 0;font-size:13px;color:#52796F;width:40%;vertical-align:top;">{esc(etiqueta)}:</td>'
            f'<td style="padding:5px 0;font-size:13px;color:#1E292E;font-weight:600;vertical-align:top;">{esc(valor)}</td>'
            f"</tr>"
            for etiqueta, valor in detalles
        )
        detalles_html = (
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
            'style="margin:18px 0;background-color:#F8FAF9;border:1px solid #E2E8E5;border-radius:8px;">'
            '<tr><td style="padding:14px 16px;">'
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
            f"{filas}"
            "</table></td></tr></table>"
        )

    accion_html = ""
    if texto_accion or (texto_boton and url_boton):
        parrafo = (
            f'<p style="margin:0 0 16px 0;font-size:13px;line-height:1.5;color:#354F52;">{esc(texto_accion)}</p>'
            if texto_accion
            else ""
        )
        boton = (
            f'<div style="text-align:center;margin:18px 0 12px 0;">'
            f'<a href="{esc(url_boton, quote=True)}" '
            f'style="display:inline-block;background-color:#354F52;color:#FFFFFF;'
            f'text-decoration:none;font-weight:600;font-size:14px;padding:12px 28px;border-radius:8px;">'
            f"{esc(texto_boton)}</a></div>"
            if texto_boton and url_boton
            else ""
        )
        respaldo = (
            f'<p style="margin:12px 0 0 0;font-size:11px;line-height:1.5;color:#6B7F7A;word-break:break-all;">'
            f"Si el botón no funciona, copia y pega este enlace:<br/>"
            f'<a href="{esc(enlace_respaldo, quote=True)}" style="color:#354F52;">{esc(enlace_respaldo)}</a></p>'
            if enlace_respaldo
            else ""
        )
        accion_html = f'<hr style="border:none;border-top:1px solid #E2E8E5;margin:20px 0;"/>{parrafo}{boton}{respaldo}'

    web_url = settings.frontend_url.rstrip("/") or "http://localhost:5173"
    contacto = settings.smtp_remitente or "viajandoya24@gmail.com"
    return (
        '<!doctype html><html lang="es"><body style="margin:0;padding:0;background-color:#F3F6F4;'
        'font-family:Arial,Helvetica,sans-serif;color:#1E292E;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;">'
        '<tr><td align="center" style="padding:0 0 18px 0;">'
        f"{logo_html}"
        '<div style="font-size:18px;font-weight:700;letter-spacing:0.1em;color:#1E292E;">VIAJANDO YA</div>'
        '<div style="font-size:11px;letter-spacing:0.16em;color:#52796F;margin-top:3px;">TRANSPORTE INTERMUNICIPAL</div>'
        "</td></tr>"
        '<tr><td style="background-color:#FFFFFF;border:1px solid #E2E8E5;border-radius:10px;overflow:hidden;">'
        '<div style="padding:26px 26px 22px 26px;">'
        f'<div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#52796F;margin-bottom:10px;">{esc(titulo)}</div>'
        f'<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#1E292E;">{saludo}</p>'
        f'<p style="margin:0;font-size:14px;line-height:1.6;color:#2F3E46;">{esc(intro)}</p>'
        f"{detalles_html}"
        f"{accion_html}"
        "</div>"
        '<div style="background-color:#F8FAF9;border-top:1px solid #E2E8E5;padding:15px 26px;font-size:12px;line-height:1.6;color:#52796F;">'
        '<div><strong>Viajando Ya</strong> — Sistema Bus Terminal</div>'
        f'<div>Correo: <a href="mailto:{esc(contacto, quote=True)}" style="color:#354F52;text-decoration:none;">{esc(contacto)}</a>'
        f' &middot; Web: <a href="{esc(web_url, quote=True)}" style="color:#354F52;text-decoration:underline;">{esc(web_url)}</a></div>'
        "</div>"
        "</td></tr>"
        "</table></td></tr></table></body></html>"
    )


class ServicioNotificaciones(ABC):
    @abstractmethod
    def enviar_correo(
        self, destinatario: str, asunto: str, cuerpo: str, html: str | None = None
    ) -> None:
        """Envía un correo genérico (texto plano y alternativa HTML)."""

    def enviar_tiquetes(
        self,
        destinatario: str,
        id_compra: int,
        codigos_tiquete: list[str],
        *,
        nombre: str | None = None,
        ruta: str | None = None,
        fecha_salida: str | None = None,
        placa_bus: str | None = None,
        total: str | None = None,
    ) -> None:
        codigos_txt = ", ".join(codigos_tiquete)
        cuerpo = f"Compra #{id_compra}. Tiquetes: {codigos_txt}"
        detalles: list[tuple[str, str]] = [("Compra", f"#{id_compra}")]
        if ruta:
            detalles.append(("Ruta", ruta))
        if fecha_salida:
            detalles.append(("Salida", fecha_salida))
        if placa_bus:
            detalles.append(("Bus", placa_bus))
        detalles.append(("Tiquetes", codigos_txt))
        if total:
            detalles.append(("Total pagado", total))
        url_panel = f"{settings.frontend_url.rstrip('/')}/confirmacion"
        html = _renderizar_correo_html(
            titulo="Confirmación de compra",
            nombre=nombre,
            intro="Tu pago fue aprobado y tus pasajes ya están emitidos. Presenta el código o QR de tu tiquete al momento de abordar.",
            detalles=detalles,
            texto_accion="Puedes consultar tus tiquetes, descargar el PDF con código QR o gestionar cancelaciones desde tu cuenta.",
            texto_boton="VER MIS TIQUETES",
            url_boton=url_panel,
        )
        self.enviar_correo(destinatario, "Tus tiquetes de viaje", cuerpo, html=html)

    def enviar_recuperacion(
        self, destinatario: str, enlace: str, nombre: str | None = None
    ) -> None:
        cuerpo = f"Usa este enlace: {enlace}"
        html = _renderizar_correo_html(
            titulo="Recuperación de contraseña",
            nombre=nombre,
            intro="Recibimos una solicitud para restablecer la contraseña de tu cuenta en Viajando Ya.",
            detalles=[
                ("Cuenta", destinatario),
                ("Vigencia del enlace", "30 minutos (un solo uso)"),
            ],
            texto_accion="Haz clic en el siguiente botón para crear una nueva contraseña. Si no solicitaste este cambio, puedes ignorar este mensaje.",
            texto_boton="RESTABLECER CONTRASEÑA",
            url_boton=enlace,
            enlace_respaldo=enlace,
        )
        self.enviar_correo(destinatario, "Recupera tu contraseña", cuerpo, html=html)

    def enviar_cancelacion_viaje(
        self,
        destinatario: str,
        id_viaje: int,
        codigos_tiquete: list[str],
        *,
        nombre: str | None = None,
        ruta: str | None = None,
        fecha_salida: str | None = None,
    ) -> None:
        codigos_txt = ", ".join(codigos_tiquete)
        cuerpo = (
            f"La empresa canceló el viaje #{id_viaje}. Se cancelaron tus tiquetes "
            f"{codigos_txt} y se te devolverá el 100 % de su valor."
        )
        detalles: list[tuple[str, str]] = [("Viaje", f"#{id_viaje}")]
        if ruta:
            detalles.append(("Ruta", ruta))
        if fecha_salida:
            detalles.append(("Salida programada", fecha_salida))
        detalles.append(("Tiquetes cancelados", codigos_txt))
        detalles.append(("Reembolso", "100 % del valor pagado"))
        url_panel = f"{settings.frontend_url.rstrip('/')}/confirmacion"
        html = _renderizar_correo_html(
            titulo="Aviso de cancelación de viaje",
            nombre=nombre,
            intro="Lamentamos informarte que la operación de este viaje fue cancelada por la empresa. Tus tiquetes quedaron anulados automáticamente con reembolso completo.",
            detalles=detalles,
            texto_accion="Puedes verificar el estado de tu reembolso en la sección Mis Tiquetes de tu cuenta.",
            texto_boton="CONSULTAR MIS TIQUETES",
            url_boton=url_panel,
        )
        self.enviar_correo(destinatario, "Tu viaje fue cancelado", cuerpo, html=html)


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

    def enviar_correo(
        self, destinatario: str, asunto: str, cuerpo: str, html: str | None = None
    ) -> None:
        self.enviados.append((destinatario, asunto, cuerpo))
        mostrar = settings.es_desarrollo and settings.mostrar_enlaces_en_consola
        logger.info("Correo a %s | %s | %s", destinatario, asunto, cuerpo if mostrar else ocultar_tokens(cuerpo))


class NotificacionesSMTP(ServicioNotificaciones):
    """Envía correos reales por SMTP con STARTTLS (Gmail, Outlook, SendGrid...).

    ``starttls`` recibe un contexto SSL por defecto: así se verifica el
    certificado y el nombre del servidor. Sin contexto, Python cifra pero acepta
    cualquier certificado y la clave SMTP podría caer en un servidor falso.
    """

    def enviar_correo(
        self, destinatario: str, asunto: str, cuerpo: str, html: str | None = None
    ) -> None:
        remitente = settings.smtp_remitente or settings.smtp_usuario
        mensaje = EmailMessage()
        mensaje["From"] = (
            remitente
            if not remitente or "<" in remitente
            else f"Viajando Ya <{remitente}>"
        )
        mensaje["To"] = destinatario
        mensaje["Subject"] = asunto
        mensaje.set_content(cuerpo)

        contenido_html = html or _renderizar_correo_html(titulo=asunto, intro=cuerpo)
        mensaje.add_alternative(contenido_html, subtype="html")
        logo_bytes = _cargar_logo_png()
        if logo_bytes is not None:
            mensaje.get_payload()[1].add_related(
                logo_bytes,
                maintype="image",
                subtype="png",
                cid="<logo_viajandoya>",
                filename="logo-viajando-ya.png",
            )
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_puerto, timeout=10) as servidor:
                servidor.starttls(context=ssl.create_default_context())
                if settings.smtp_usuario:
                    servidor.login(settings.smtp_usuario, settings.smtp_clave)
                servidor.send_message(mensaje)
        except (smtplib.SMTPException, OSError):
            # Nunca se registra el cuerpo: puede llevar el token de recuperación.
            logger_smtp.exception("No se pudo enviar el correo '%s' a %s", asunto, destinatario)


_consola: NotificacionesConsola | None = None


def get_notificaciones() -> ServicioNotificaciones:
    """Dependencia de FastAPI: SMTP si está configurado; consola solo en desarrollo."""
    global _consola
    if settings.smtp_host:
        return NotificacionesSMTP()
    if not settings.es_desarrollo:
        # validar_configuracion() ya lo impide al arrancar; esto es una segunda barrera.
        raise ServicioNoDisponibleError("No hay proveedor de correo configurado")
    if _consola is None:
        _consola = NotificacionesConsola()
    return _consola
