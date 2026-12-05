"""Unidad de trabajo: dónde empieza y termina cada transacción.

- Los repositorios nunca hacen commit (solo flush); los servicios confirman.
- Restablecer la contraseña: ver test_unidad_de_trabajo_identidad.py.
- La pasarela se llama SIN transacción abierta, y el resultado se guarda en
  una segunda transacción corta. Si esa falla, el pago queda PENDIENTE.
"""

import logging
import re
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import event, select
from sqlalchemy.exc import OperationalError

from app.core import database
from app.enums import EstadoPago, EstadoReembolso
from app.models.pagos import Pago
from app.services import pagos as servicio_pagos
from tests.test_pagos import (  # noqa: F401 - fixtures de Pagos
    ID_ANA,
    ana,
    client,
    pagar,
    pasarela,
    reembolsar,
    ventas,
)

CARPETA_APP = Path(__file__).resolve().parents[1] / "app"


# --------------------------------------------------------- reglas de código

def test_los_repositorios_nunca_hacen_commit() -> None:
    for archivo in (CARPETA_APP / "repositories").glob("*.py"):
        codigo = archivo.read_text(encoding="utf-8")
        assert not re.search(r"\.(commit|rollback)\(", codigo), f"{archivo.name} confirma transacciones"


# ----------------------------------------------- pasarela fuera de transacción

def _vigilar_transacciones(sesion, pasarela) -> list[bool]:
    """Anota, en cada llamada a la pasarela, si había alguna transacción abierta."""
    abiertas: set = set()
    event.listen(sesion, "after_begin", lambda s, t, c: abiertas.add(s))
    event.listen(sesion, "after_commit", lambda s: abiertas.discard(s))
    event.listen(sesion, "after_rollback", lambda s: abiertas.discard(s))
    vistas: list[bool] = []
    cobrar, reembolsar_original = pasarela.cobrar, pasarela.reembolsar

    def cobrar_vigilado(*a, **k):
        vistas.append(any(s.in_transaction() for s in abiertas))
        return cobrar(*a, **k)

    def reembolsar_vigilado(*a, **k):
        vistas.append(any(s.in_transaction() for s in abiertas))
        return reembolsar_original(*a, **k)

    pasarela.cobrar, pasarela.reembolsar = cobrar_vigilado, reembolsar_vigilado
    return vistas


def test_la_pasarela_se_llama_sin_transaccion_abierta(client, ana, ventas, sesion, pasarela) -> None:
    vistas = _vigilar_transacciones(sesion, pasarela)
    ventas.agregar(1, ID_ANA)
    r = pagar(client, ana)
    assert r.status_code == 201, r.text
    reembolso = reembolsar(sesion, pasarela, r.json()["idPago"], 10, "1000")
    assert reembolso.estado == EstadoReembolso.PROCESADO
    assert vistas == [False, False]  # ni el cobro ni el reembolso tenían la base "agarrada"


def test_si_falla_guardar_el_resultado_el_pago_queda_pendiente(
    client, ana, ventas, sesion, monkeypatch, caplog
) -> None:
    ventas.agregar(1, ID_ANA)
    confirmar_real = database.confirmar
    llamadas = {"n": 0}

    def confirmar_que_falla_la_segunda_vez(db):
        llamadas["n"] += 1
        if llamadas["n"] == 2:  # (c): después de que la pasarela ya cobró
            db.rollback()
            raise OperationalError("UPDATE pagos", {}, Exception("se cayó la base"))
        confirmar_real(db)

    monkeypatch.setattr(servicio_pagos, "confirmar", confirmar_que_falla_la_segunda_vez)
    with caplog.at_level(logging.CRITICAL, logger="app.services.pagos"):
        r = pagar(client, ana)
    assert r.status_code == 503
    assert "verificación" in r.json()["detail"]
    assert "CONCILIAR" in caplog.text and "TX-1" in caplog.text  # referencia para conciliar

    with sesion() as db:
        pago = db.scalar(select(Pago))
        assert pago.estado == EstadoPago.PENDIENTE  # la huella del cobro no se perdió
    # Y sigue apartando la compra: no se puede cobrar otra vez.
    monkeypatch.setattr(servicio_pagos, "confirmar", confirmar_real)
    assert pagar(client, ana).status_code == 409


def test_reembolso_pendiente_aparta_el_saldo(client, ana, ventas, sesion, pasarela, monkeypatch) -> None:
    """Mientras la pasarela procesa un reembolso, ese dinero ya no está disponible."""
    ventas.agregar(1, ID_ANA, total="100000")
    id_pago = pagar(client, ana).json()["idPago"]
    vistos: list[Decimal] = []
    original = pasarela.reembolsar

    def reembolsar_y_mirar_saldo(referencia, valor, referencia_interna):
        with sesion() as otra:  # otra petición mira el saldo en ese momento
            vistos.append(otra.get(Pago, id_pago).saldo_reembolsable())
        return original(referencia, valor, referencia_interna)

    pasarela.reembolsar = reembolsar_y_mirar_saldo
    reembolsar(sesion, pasarela, id_pago, 10, "60000")
    assert vistos == [Decimal("40000")]
    with pytest.raises(servicio_pagos.ReglaNegocioError):
        reembolsar(sesion, pasarela, id_pago, 11, "60000")
