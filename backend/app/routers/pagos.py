"""Endpoints del dominio Pagos. Prefijo final: /api/v1/pagos

Seguridad:
- Todos los endpoints exigen sesión (token Bearer).
- Cada cliente solo ve SUS pagos y reembolsos; un id ajeno responde 404.
- El administrador ve todo y es el único que puede reintentar reembolsos.
- Pedir un reembolso NO es un endpoint: lo hace Ventas por dentro al cancelar
  (``services.pagos.solicitar_reembolso``).
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import requiere_admin, usuario_actual
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.models.identidad import Usuario
from app.schemas.pagos import PagoCrear, PagoRespuesta, ReembolsoRespuesta
from app.services import pagos as servicio
from app.services.pagos import (
    ConsultaCompras,
    NoEncontradoError,
    ReglaNegocioError,
    ServicioNoDisponibleError,
    get_consulta_compras,
)

router = APIRouter(prefix="/pagos", tags=["pagos"])


def _a_http(error: Exception) -> HTTPException:
    if isinstance(error, NoEncontradoError):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail=str(error))
    if isinstance(error, ServicioNoDisponibleError):
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error))
    return HTTPException(status.HTTP_409_CONFLICT, detail=str(error))


ERRORES = (NoEncontradoError, ReglaNegocioError, ServicioNoDisponibleError)


@router.post("", response_model=PagoRespuesta, status_code=status.HTTP_201_CREATED)
def procesar_pago(
    datos: PagoCrear,
    usuario: Usuario = Depends(usuario_actual),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
    compras: ConsultaCompras = Depends(get_consulta_compras),
):
    """Cobra una compra propia. El valor se toma de la compra, no del JSON.

    Responde 201 con estado APROBADO o RECHAZADO.
    """
    try:
        return servicio.procesar_pago(db, pasarela, compras, datos, usuario)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("", response_model=list[PagoRespuesta])
def listar_pagos(
    id_compra: int = Query(alias="idCompra", gt=0),
    usuario: Usuario = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    """Intentos de pago de una compra (el cliente solo ve los suyos)."""
    return servicio.listar_pagos_de_compra(db, id_compra, usuario)


@router.get("/reembolsos/{id_reembolso}", response_model=ReembolsoRespuesta)
def obtener_reembolso(
    id_reembolso: int,
    usuario: Usuario = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    try:
        return servicio.obtener_reembolso(db, id_reembolso, usuario)
    except ERRORES as error:
        raise _a_http(error) from error


@router.post("/reembolsos/{id_reembolso}/reintentar", response_model=ReembolsoRespuesta)
def reintentar_reembolso(
    id_reembolso: int,
    _admin: Usuario = Depends(requiere_admin),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Vuelve a enviar a la pasarela un reembolso FALLIDO (solo ADMINISTRADOR)."""
    try:
        return servicio.reintentar_reembolso(db, pasarela, id_reembolso)
    except ERRORES as error:
        raise _a_http(error) from error


@router.get("/{id_pago}", response_model=PagoRespuesta)
def obtener_pago(
    id_pago: int,
    usuario: Usuario = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    try:
        return servicio.obtener_pago(db, id_pago, usuario)
    except ERRORES as error:
        raise _a_http(error) from error
