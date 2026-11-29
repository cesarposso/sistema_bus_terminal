from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# La prueba del viaje de ejemplo (camelCase) se movió a tests/test_operacion.py,
# porque /operacion/viajes ahora lee de la base de datos.
