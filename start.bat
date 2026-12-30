@echo off
cd /d "%~dp0backend"
if not exist .venv python -m venv .venv
.venv\Scripts\python -m pip install -q -r requirements.txt
start "backend" .venv\Scripts\python -m uvicorn main:app --port 8000
cd /d "%~dp0frontend"
call npm install
start "frontend" cmd /k npm run dev -- --open
