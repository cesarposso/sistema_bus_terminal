# Sistema Bus Terminal (Monorepo)

Estructura base para el sistema de venta de tiquetes de buses intermunicipales.

## Estructura

- `frontend/` — Aplicación web (Vite + React + TypeScript + Tailwind v4 + shadcn/ui + MSW)
- `backend/` — API REST (FastAPI + SQLAlchemy 2.x + Alembic + Pydantic v2)
- `docs/` — Contrato API (`docs/CONTRATO.md`) y MER (`docs/mer_unificado.html`)

## Requisitos previos

- Node.js 20+ y npm
- Python 3.11+

## Configuración inicial

### 1. Hook pre-commit de seguridad (una vez por clon)

```bash
git config core.hooksPath .githooks
```

Bloquea commits con archivos `.env`, llaves privadas o secretos reales (`SECRET_KEY=`, `DATABASE_URL=`, etc.).

### 2. Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Configura `DATABASE_URL` y `SECRET_KEY` en `backend/.env` (si dejas `DATABASE_URL` vacío en desarrollo, usa SQLite local `./dev.db` por defecto).

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env
```

### 4. Raíz (para levantar ambos juntos)

```bash
npm install
```

## Cómo levantar el proyecto

- **Solo Frontend** (puerto `5173`, con mocks MSW si `VITE_USE_MOCK=true`):
  ```bash
  npm run dev:front
  ```
- **Solo Backend** (puerto `8000`, con el `.venv` activo o en el PATH):
  ```bash
  npm run dev:back
  ```
- **Ambos juntos** (asegúrate de tener el `.venv` del backend activo en la terminal):
  ```bash
  npm run dev
  ```

## Contrato y generación de tipos

Consulta [docs/CONTRATO.md](./docs/CONTRATO.md). Con el backend corriendo en `http://localhost:8000`, regenera los tipos TypeScript en `frontend/` con:

```bash
npm --prefix frontend run gen:api
```
