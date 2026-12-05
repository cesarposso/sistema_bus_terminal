# Backend — Sistema Bus Terminal (FastAPI)

Esqueleto base por dominios (`identidad`, `operacion`, `ventas`, `pagos`).

## Instalación y arranque local

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Endpoints iniciales disponibles:
- `GET http://localhost:8000/health`
- `GET http://localhost:8000/docs` (solo con `ENTORNO=desarrollo`; en producción `/docs`, `/redoc` y `/openapi.json` están apagados)
- `GET http://localhost:8000/api/v1/operacion/viajes` (ejemplo mínimo en `camelCase`)

## Migraciones con Alembic

Una vez definidos los modelos en `app/models/` e importados en `app/models/__init__.py`:

```bash
alembic revision --autogenerate -m "inicial"
alembic upgrade head
```

## Tests

```bash
pytest tests
```
