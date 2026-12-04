"""Unidad de trabajo en Identidad: restablecer la contraseña es UNA transacción."""

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.models.identidad import TokenRecuperacion
from app.services.identidad import UsuarioService
from tests.test_identidad import (  # noqa: F401 - fixtures compartidas
    API,
    cabecera,
    client,
    notificaciones,
    registrar,
    sesion,
    token_del_correo,
)


# ---------------------------------------------------- restablecer contraseña

def test_si_falla_el_cambio_de_contrasena_el_token_no_se_quema(
    client, sesion, notificaciones, monkeypatch
) -> None:
    registrar(client)
    client.post(f"{API}/auth/recuperar", json={"correo": "ana@correo.com"})
    token = token_del_correo(notificaciones)

    original = UsuarioService.preparar_cambio_de_contrasena

    def falla(self, *args, **kwargs):
        raise OperationalError("UPDATE usuarios", {}, Exception("se cayó la base"))

    monkeypatch.setattr(UsuarioService, "preparar_cambio_de_contrasena", falla)
    cuerpo = {"token": token, "nuevaContrasena": "NuevaClave99"}
    with pytest.raises(OperationalError):
        client.post(f"{API}/auth/restablecer", json=cuerpo)

    with sesion() as db:
        assert db.scalar(select(TokenRecuperacion.usado)) is False  # se deshizo todo

    monkeypatch.setattr(UsuarioService, "preparar_cambio_de_contrasena", original)
    assert client.post(f"{API}/auth/restablecer", json=cuerpo).status_code == 200
    assert cabecera(client, contrasena="NuevaClave99")
