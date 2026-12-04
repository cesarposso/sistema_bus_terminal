from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from app.core.config import settings, validar_configuracion
from app.core.exceptions import ErrorDeDominio
from app.routers import identidad, operacion, pagos, ventas

validar_configuracion()  # en producción falla al arrancar si la configuración es insegura



def opciones_documentacion(es_desarrollo: bool) -> dict:
    """/docs, /redoc y /openapi.json solo en desarrollo: en producción no se le
    entrega a cualquiera el mapa completo de la API."""
    return {} if es_desarrollo else {"docs_url": None, "redoc_url": None, "openapi_url": None}


app = FastAPI(title=settings.app_name, **opciones_documentacion(settings.es_desarrollo))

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


app.include_router(identidad.router, prefix=settings.api_v1_prefix)
app.include_router(identidad.usuarios_router, prefix=settings.api_v1_prefix)
app.include_router(operacion.router, prefix=settings.api_v1_prefix)
app.include_router(ventas.router, prefix=settings.api_v1_prefix)
app.include_router(pagos.router, prefix=settings.api_v1_prefix)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
