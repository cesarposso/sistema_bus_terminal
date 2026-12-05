"""Endpoints del dominio Pagos. Prefijo final: /api/v1/pagos

Seguridad:
- Todos los endpoints exigen sesión (token Bearer).
- Cada cliente solo ve SUS pagos y reembolsos; un id ajeno responde 404.
- El administrador ve todo y es el único que puede reintentar y conciliar.
- ``POST /pagos`` tiene límite por usuario (nadie prueba tarjetas en masa) y
  cada compra admite máximo 5 rechazos.
- Si la pasarela no responde, el pago queda PENDIENTE (503 "en verificación")
  y el administrador lo resuelve con ``/conciliar``: nunca se cobra dos veces.
- Pedir un reembolso NO es un endpoint: lo hace Ventas por dentro al cancelar
  (``services.pagos.solicitar_reembolso``).
"""

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import UsuarioAutenticado, requiere_admin, usuario_actual
from app.core.limitador import limitar_por_usuario
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.schemas.pagos import PagoCrear, PagoRespuesta, ReembolsoRespuesta
from app.services import pagos as servicio
from app.services.pagos import ConsultaCompras, get_consulta_compras

router = APIRouter(prefix="/pagos", tags=["pagos"])

LIMITE_PAGOS = limitar_por_usuario("pagos", maximo=10, ventana_seg=600)


@router.post("", response_model=PagoRespuesta, status_code=status.HTTP_201_CREATED)
def procesar_pago(
    datos: PagoCrear,
    tareas: BackgroundTasks,
    usuario: UsuarioAutenticado = LIMITE_PAGOS,
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
    compras: ConsultaCompras = Depends(get_consulta_compras),
):
    """Cobra una compra propia. El valor se toma de la compra, no del JSON.

    - 201 con estado APROBADO o RECHAZADO.
    - 409 si la compra no se puede pagar, o si se aprobó pero la compra ya no
      era válida (en ese caso el dinero se devuelve completo).
    - 503 si la pasarela no respondió: el pago queda en verificación.
    """
    return servicio.procesar_pago(db, pasarela, compras, datos, usuario, tareas)


@router.get("", response_model=list[PagoRespuesta])
def listar_pagos(
    id_compra: int = Query(alias="idCompra", gt=0),
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    """Intentos de pago de una compra (el cliente solo ve los suyos)."""
    return servicio.listar_pagos_de_compra(db, id_compra, usuario)


@router.get("/reembolsos/{id_reembolso}", response_model=ReembolsoRespuesta)
def obtener_reembolso(
    id_reembolso: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    return servicio.obtener_reembolso(db, id_reembolso, usuario)


@router.post("/reembolsos/{id_reembolso}/reintentar", response_model=ReembolsoRespuesta)
def reintentar_reembolso(
    id_reembolso: int,
    _admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Vuelve a enviar a la pasarela un reembolso FALLIDO (solo ADMINISTRADOR)."""
    return servicio.reintentar_reembolso(db, pasarela, id_reembolso)


@router.post("/reembolsos/{id_reembolso}/conciliar", response_model=ReembolsoRespuesta)
def conciliar_reembolso(
    id_reembolso: int,
    _admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Resuelve un reembolso PENDIENTE de hace más de 5 minutos preguntándole
    a la pasarela (solo ADMINISTRADOR)."""
    return servicio.conciliar_reembolso(db, pasarela, id_reembolso)


@router.post("/{id_pago}/conciliar", response_model=PagoRespuesta)
def conciliar_pago(
    id_pago: int,
    _admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
    compras: ConsultaCompras = Depends(get_consulta_compras),
):
    """Resuelve un pago PENDIENTE de hace más de 5 minutos (la pasarela no
    respondió) preguntándole a la pasarela (solo ADMINISTRADOR)."""
    return servicio.conciliar_pago(db, pasarela, compras, id_pago)


@router.get("/{id_pago}", response_model=PagoRespuesta)
def obtener_pago(
    id_pago: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    return servicio.obtener_pago(db, id_pago, usuario)
