@echo off
echo Starting Olive Assistant...

:: Kill old processes
taskkill /F /IM python.exe /T >nul 2>&1
taskkill /F /IM node.exe /T >nul 2>&1
timeout /t 2 /nobreak >nul

:: Start backend
start "Backend" cmd /k "cd /d c:\Users\Mega-Pc\agritech\olive-assistant && python -m uvicorn backend.main:app --port 8000"

:: Wait a moment then start frontend
timeout /t 3 /nobreak >nul
start "Frontend" cmd /k "set PATH=C:\Program Files\nodejs;%PATH% && cd /d c:\Users\Mega-Pc\agritech\olive-assistant\frontend && npm run dev"

:: Wait for frontend then open browser
timeout /t 8 /nobreak >nul
start "" "http://localhost:5200"

echo Done! Check the two windows that opened.
