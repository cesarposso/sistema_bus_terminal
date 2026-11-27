from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_viajes_ejemplo_camelcase() -> None:
    response = client.get("/api/v1/operacion/viajes")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) > 0
    primer_viaje = data[0]
    assert "idViaje" in primer_viaje
    assert "id_viaje" not in primer_viaje
