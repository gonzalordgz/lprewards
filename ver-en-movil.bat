@echo off
setlocal
cd /d "%~dp0"
title Pasos - enlace para el movil

rem 1) Servidor local (si ya esta abierto, este segundo intento se cierra solo).
where py >nul 2>nul
if not errorlevel 1 (
  start "Pasos - servidor local" /min py -3 -m http.server 8765 --bind 127.0.0.1
) else (
  start "Pasos - servidor local" /min python -m http.server 8765 --bind 127.0.0.1
)
timeout /t 2 /nobreak >nul

where cloudflared >nul 2>nul
if errorlevel 1 (
  echo No se encontro cloudflared. Instalalo con:  winget install Cloudflare.cloudflared
  pause
  exit /b 1
)

echo.
echo  Creando un enlace HTTPS temporal para abrir Pasos en el movil...
echo  En unos segundos aparecera una direccion parecida a:
echo      https://palabras-al-azar.trycloudflare.com
echo  Abrela en el movil (o mandatela por WhatsApp). Funciona con datos o con otra Wi-Fi.
echo  Mientras esta ventana siga abierta, el enlace funciona. Cierrala para cortarlo.
echo  OJO: cualquiera que tenga el enlace puede ver la app mientras este abierta.
echo.
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8765
