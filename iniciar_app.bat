@echo off
setlocal

echo Iniciando entorno local de desarrollo...
echo - Backend: FastAPI (uvicorn --reload)
echo - Frontend: Vite (npm run dev)

start "Backend - FastAPI" /D "%~dp0backend" cmd /k "if exist .venv\Scripts\activate.bat (call .venv\Scripts\activate.bat) && alembic upgrade head && python seed.py && uvicorn app.main:app --reload"
start "Frontend - Vite" /D "%~dp0frontend" cmd /k "npm run dev"

echo Ventanas de backend y frontend iniciadas.
endlocal
