"""Endpoints del dominio Pagos. Prefijo final: /api/v1/pagos"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.schemas.pagos import PagoCrear, PagoRespuesta, ReembolsoCrear, ReembolsoRespuesta
from app.services import pagos as servicio
from app.services.pagos import NoEncontradoError, ReglaNegocioError

router = APIRouter(prefix="/pagos", tags=["pagos"])


def _a_http(error: Exception) -> HTTPException:
    if isinstance(error, NoEncontradoError):
        return HTTPException(status.HTTP_404_NOT_FOUND, detail=str(error))
    return HTTPException(status.HTTP_409_CONFLICT, detail=str(error))


@router.post("", response_model=PagoRespuesta, status_code=status.HTTP_201_CREATED)
def procesar_pago(
    datos: PagoCrear,
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Cobra una compra. Responde 201 con estado APROBADO o RECHAZADO."""
    try:
        return servicio.procesar_pago(db, pasarela, datos)
    except (NoEncontradoError, ReglaNegocioError) as error:
        raise _a_http(error) from error


@router.get("", response_model=list[PagoRespuesta])
def listar_pagos(id_compra: int = Query(alias="idCompra", gt=0), db: Session = Depends(get_db)):
    """Lista los intentos de pago de una compra."""
    return servicio.listar_pagos_de_compra(db, id_compra)


@router.get("/reembolsos/{id_reembolso}", response_model=ReembolsoRespuesta)
def obtener_reembolso(id_reembolso: int, db: Session = Depends(get_db)):
    try:
        return servicio.obtener_reembolso(db, id_reembolso)
    except NoEncontradoError as error:
        raise _a_http(error) from error


@router.post("/reembolsos/{id_reembolso}/reintentar", response_model=ReembolsoRespuesta)
def reintentar_reembolso(
    id_reembolso: int,
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Vuelve a enviar a la pasarela un reembolso FALLIDO."""
    try:
        return servicio.reintentar_reembolso(db, pasarela, id_reembolso)
    except (NoEncontradoError, ReglaNegocioError) as error:
        raise _a_http(error) from error


@router.get("/{id_pago}", response_model=PagoRespuesta)
def obtener_pago(id_pago: int, db: Session = Depends(get_db)):
    try:
        return servicio.obtener_pago(db, id_pago)
    except NoEncontradoError as error:
        raise _a_http(error) from error


@router.post("/{id_pago}/reembolsos", response_model=ReembolsoRespuesta, status_code=status.HTTP_201_CREATED)
def solicitar_reembolso(
    id_pago: int,
    datos: ReembolsoCrear,
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Devuelve dinero de un pago aprobado por una cancelación (la llama Ventas)."""
    try:
        return servicio.solicitar_reembolso(db, pasarela, id_pago, datos)
    except (NoEncontradoError, ReglaNegocioError) as error:
        raise _a_http(error) from error
