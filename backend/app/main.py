from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from app.core.config import settings, validar_configuracion
from app.core.exceptions import ErrorDeDominio
from app.routers import identidad, operacion, pagos, ventas
from app.services import operacion as servicio_operacion
from app.services import pagos as servicio_pagos
from app.services import ventas_puertos as puertos_ventas

validar_configuracion()  # en producción falla al arrancar si la configuración es insegura

# Puertos entre dominios: Operación y Pagos NO importan Ventas (evita ciclos);
# aquí, que sí conoce a todos, se les entrega la implementación real por DI.
PUERTOS_POR_DEFECTO = {
    servicio_operacion.get_ventas_de_viaje: lambda: puertos_ventas.TiquetesDeViaje(),
    servicio_pagos.get_consulta_compras: lambda: puertos_ventas.ComprasDeVentas(),
}


def opciones_documentacion(es_desarrollo: bool) -> dict:
    """/docs, /redoc y /openapi.json solo en desarrollo: en producción no se le
    entrega a cualquiera el mapa completo de la API."""
    return {} if es_desarrollo else {"docs_url": None, "redoc_url": None, "openapi_url": None}


app = FastAPI(title=settings.app_name, **opciones_documentacion(settings.es_desarrollo))
app.dependency_overrides.update(PUERTOS_POR_DEFECTO)

# Rutas cuyas respuestas llevan datos personales o tokens: nadie las guarda en caché.
RUTAS_SIN_CACHE = (f"{settings.api_v1_prefix}/auth", f"{settings.api_v1_prefix}/usuarios",
                   f"{settings.api_v1_prefix}/ventas", f"{settings.api_v1_prefix}/pagos")


@app.middleware("http")
async def cabeceras_de_seguridad(request: Request, siguiente):
    respuesta = await siguiente(request)
    # El navegador no "adivina" el tipo de contenido (evita que un JSON se lea como HTML).
    respuesta.headers.setdefault("X-Content-Type-Options", "nosniff")
    if request.url.path.startswith(RUTAS_SIN_CACHE) or "authorization" in request.headers:
        respuesta.headers["Cache-Control"] = "no-store"
    return respuesta


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,  # nunca "*" (lo impide config.py)
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(ErrorDeDominio)
def error_de_dominio(_request: Request, error: ErrorDeDominio) -> JSONResponse:
    """Único punto donde un error de negocio se vuelve HTTP (ver core/exceptions.py)."""
    return JSONResponse(status_code=error.codigo_http, content={"detail": str(error)}, headers=error.cabeceras)


@app.exception_handler(IntegrityError)
def conflicto_en_base_de_datos(_request: Request, _error: IntegrityError) -> JSONResponse:
    """Dos peticiones simultáneas crean el mismo dato (misma placa, mismo correo...).

    Las dos pasan la validación del servicio, pero el índice UNIQUE de la base
    solo deja guardar una. A la otra se le responde 409 y no 500. No se manda
    el texto del error: revelaría nombres de tablas y restricciones.
    """
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": "El registro entra en conflicto con otro que ya existe. Revisa los datos e inténtalo de nuevo"},
    )


@app.exception_handler(DataError)
@app.exception_handler(OverflowError)
def dato_fuera_de_rango(_request: Request, _error: Exception) -> JSONResponse:
    """La base rechazó un valor (un id de 30 dígitos, un texto muy largo...).
    Es un error del dato enviado: 400, no 500, y sin el texto interno.
    (SQLite lo reporta como OverflowError; PostgreSQL, como DataError.)"""
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": "Algún dato está fuera del rango permitido"},
    )


@app.exception_handler(StaleDataError)
def cambio_simultaneo(_request: Request, _error: StaleDataError) -> JSONResponse:
    """Dos peticiones cambiaron la misma silla al mismo tiempo (columna ``version``
    de ``sillas_viaje``). Gana la primera; a la otra se le responde 409."""
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": "Alguien más acaba de cambiar estas sillas. Actualiza el mapa e inténtalo de nuevo"},
    )


app.include_router(identidad.router, prefix=settings.api_v1_prefix)
app.include_router(identidad.usuarios_router, prefix=settings.api_v1_prefix)
app.include_router(operacion.router, prefix=settings.api_v1_prefix)
app.include_router(ventas.router, prefix=settings.api_v1_prefix)
app.include_router(pagos.router, prefix=settings.api_v1_prefix)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
