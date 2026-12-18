@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if not errorlevel 1 (
  start "Pasos - servidor local" py -3 -m http.server 8765 --bind 127.0.0.1
  goto open_browser
)

where python >nul 2>nul
if not errorlevel 1 (
  start "Pasos - servidor local" python -m http.server 8765 --bind 127.0.0.1
  goto open_browser
)

echo No se encontro Python 3. Instala Python o abre el proyecto con Live Server en VS Code.
pause
exit /b 1

:open_browser
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8765/index.html"
exit /b 0
