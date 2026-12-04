from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings, validar_configuracion
from app.routers import identidad, operacion, pagos, ventas

validar_configuracion()  # en producción falla al arrancar si la configuración es insegura

app = FastAPI(title=settings.app_name)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(identidad.router, prefix=settings.api_v1_prefix)
app.include_router(identidad.usuarios_router, prefix=settings.api_v1_prefix)
app.include_router(operacion.router, prefix=settings.api_v1_prefix)
app.include_router(ventas.router, prefix=settings.api_v1_prefix)
app.include_router(pagos.router, prefix=settings.api_v1_prefix)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
