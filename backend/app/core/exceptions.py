"""Errores de dominio: UNA sola lista para todo el backend.

Los servicios lanzan estos errores y NO saben de HTTP. ``main.py`` tiene un
solo ``@app.exception_handler(ErrorDeDominio)`` que los convierte en la
respuesta ``{"detail": "..."}`` con el código de ``codigo_http``. Así los
routers no necesitan try/except.

| Error                      | HTTP | Cuándo                                         |
|----------------------------|------|------------------------------------------------|
| SolicitudInvalidaError     | 400  | El dato llegó bien formado pero no sirve (token de recuperación vencido) |
| NoAutenticadoError         | 401  | Credenciales inválidas o sesión vencida        |
| PermisoDenegadoError       | 403  | Hay sesión pero no permiso                     |
| NoEncontradoError          | 404  | No existe, o no es de quien lo pide            |
| ReglaNegocioError          | 409  | Rompe una regla (duplicado, estado no válido)  |
| ServicioNoDisponibleError  | 503  | Falta un dominio o un sistema externo          |
"""

from fastapi import status


class ErrorDeDominio(Exception):
    codigo_http: int = status.HTTP_400_BAD_REQUEST
    cabeceras: dict[str, str] | None = None


class SolicitudInvalidaError(ErrorDeDominio):
    codigo_http = status.HTTP_400_BAD_REQUEST


class NoAutenticadoError(ErrorDeDominio):
    codigo_http = status.HTTP_401_UNAUTHORIZED
    cabeceras = {"WWW-Authenticate": "Bearer"}


class PermisoDenegadoError(ErrorDeDominio):
    codigo_http = status.HTTP_403_FORBIDDEN


class NoEncontradoError(ErrorDeDominio):
    codigo_http = status.HTTP_404_NOT_FOUND


class ReglaNegocioError(ErrorDeDominio):
    codigo_http = status.HTTP_409_CONFLICT


class ServicioNoDisponibleError(ErrorDeDominio):
    codigo_http = status.HTTP_503_SERVICE_UNAVAILABLE
