"""Endpoints del dominio Ventas (central de tiquetes). Prefijo final: /api/v1/ventas

Seguridad:
- El mapa de sillas es público (como el buscador de viajes), pero de un viaje
  CANCELADO, FINALIZADO o de una ruta inactiva solo lo ve el administrador.
- Todo lo demás exige sesión. Cada cliente solo ve y cambia SUS compras y
  tiquetes; un id ajeno responde 404.
- Las ventas por viaje y volver a pedir un reembolso son solo de ADMINISTRADOR.

Flujo de compra para el frontend (ver docs/VENTAS.md):
1. GET  /viajes/{idViaje}/sillas              -> mapa (M03)
2. POST /compras  {idViaje, idsSilla}          -> compra PENDIENTE_PAGO, 10 min
3. PUT  /compras/{id}/pasajeros {pasajeros}    -> datos por tiquete (M04)
4. POST /pagos {idCompra, metodo}  (dominio Pagos) -> si aprueba: PAGADA
5. GET  /compras/{id}                          -> tiquetes con código (M06)
"""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import UsuarioAutenticado, requiere_admin, usuario_actual, usuario_opcional
from app.core.limitador import limitar_por_usuario
from app.enums import TipoDocumento
from app.externos.pasarela_pago import PasarelaPago, get_pasarela
from app.schemas.pagos import ReembolsoRespuesta
from app.schemas.ventas import (
    CancelacionRespuesta,
    CompraCrear,
    CompraRespuesta,
    PasajeroRespuesta,
    PasajerosAsignar,
    SillaViajeRespuesta,
    SimulacionCancelacion,
    VentasDeViajeRespuesta,
)
from app.services import ventas as servicio

router = APIRouter(prefix="/ventas", tags=["ventas"])

# Frenos por USUARIO (después de autenticar; así varios estudiantes detrás de la
# misma IP no se bloquean entre ellos y las peticiones sin token no gastan cupo).
LIMITE_RESERVAS = limitar_por_usuario("reservas", maximo=20, ventana_seg=600)
LIMITE_PASAJEROS = limitar_por_usuario("pasajeros", maximo=30, ventana_seg=600)
LIMITE_AUTOCOMPLETAR = limitar_por_usuario("autocompletar", maximo=30, ventana_seg=600)


# ------------------------------------------------------------ mapa de sillas
@router.get("/viajes/{id_viaje}/sillas", response_model=list[SillaViajeRespuesta])
def mapa_de_sillas(
    id_viaje: int,
    usuario: UsuarioAutenticado | None = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """RF-14: sillas con estado DISPONIBLE, RESERVADA, VENDIDA o BLOQUEADA."""
    return servicio.mapa_de_sillas(db, id_viaje, usuario)


@router.get("/viajes/{id_viaje}/ventas", response_model=VentasDeViajeRespuesta)
def ventas_de_viaje(
    id_viaje: int,
    _admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
):
    """RF-28 (solo ADMINISTRADOR): sillas vendidas, recaudo y pasajeros."""
    return servicio.ventas_de_viaje(db, id_viaje)


# ------------------------------------------------------------------ compras
@router.post("/compras", response_model=CompraRespuesta, status_code=status.HTTP_201_CREATED)
def reservar_sillas(
    datos: CompraCrear,
    usuario: UsuarioAutenticado = LIMITE_RESERVAS,
    db: Session = Depends(get_db),
):
    """RF-15: reserva de 1 a 5 sillas por 10 minutos. 409 si alguna ya no está libre."""
    return servicio.reservar_sillas(db, datos, usuario)


@router.get("/compras/mias", response_model=list[CompraRespuesta])
def mis_compras(
    limite: int = Query(50, ge=1, le=100),
    desde: int = Query(0, ge=0, le=1_000_000),
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    """RF-23: compras del cliente (de la más nueva a la más vieja, de a ``limite``)."""
    return servicio.mis_compras(db, usuario, limite, desde)


@router.get("/compras/{id_compra}", response_model=CompraRespuesta)
def obtener_compra(
    id_compra: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    return servicio.obtener_compra(db, id_compra, usuario)


@router.put("/compras/{id_compra}/pasajeros", response_model=CompraRespuesta)
def asignar_pasajeros(
    id_compra: int,
    datos: PasajerosAsignar,
    usuario: UsuarioAutenticado = LIMITE_PASAJEROS,
    db: Session = Depends(get_db),
):
    """RF-16: datos del pasajero de cada tiquete."""
    return servicio.asignar_pasajeros(db, id_compra, datos, usuario)


@router.delete("/compras/{id_compra}/tiquetes/{id_tiquete}", response_model=CompraRespuesta)
def quitar_tiquete(
    id_compra: int,
    id_tiquete: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    """RF-16: quita el pasajero y libera su silla."""
    return servicio.quitar_tiquete(db, id_compra, id_tiquete, usuario)


@router.get("/pasajeros", response_model=PasajeroRespuesta)
def buscar_pasajero(
    tipo_documento: TipoDocumento = Query(alias="tipoDocumento"),
    numero_documento: str = Query(alias="numeroDocumento", min_length=5, max_length=30, pattern=r"^[A-Za-z0-9]+$"),
    usuario: UsuarioAutenticado = LIMITE_AUTOCOMPLETAR,
    db: Session = Depends(get_db),
):
    """Autocompletar: solo pasajeros de TU libreta (si no, 404)."""
    return servicio.buscar_pasajero(db, tipo_documento, numero_documento, usuario)


# ------------------------------------------------------------ cancelaciones
@router.get("/tiquetes/{id_tiquete}/cancelacion/simular", response_model=SimulacionCancelacion)
def simular_cancelacion(
    id_tiquete: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    """RF-24: muestra el porcentaje y el valor a devolver ANTES de cancelar."""
    return servicio.simular_cancelacion(db, id_tiquete, usuario)


@router.post("/tiquetes/{id_tiquete}/cancelar", response_model=CancelacionRespuesta)
def cancelar_tiquete(
    id_tiquete: int,
    usuario: UsuarioAutenticado = Depends(usuario_actual),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """RF-24 y RF-25: cancela, libera la silla y pide el reembolso a Pagos."""
    return servicio.cancelar_tiquete(db, pasarela, id_tiquete, usuario)


@router.post("/cancelaciones/{id_cancelacion}/reembolso", response_model=ReembolsoRespuesta)
def volver_a_pedir_reembolso(
    id_cancelacion: int,
    _admin: UsuarioAutenticado = Depends(requiere_admin),
    db: Session = Depends(get_db),
    pasarela: PasarelaPago = Depends(get_pasarela),
):
    """Solo ADMINISTRADOR: para una cancelación que se quedó sin reembolso."""
    return servicio.volver_a_pedir_reembolso(db, pasarela, id_cancelacion)
