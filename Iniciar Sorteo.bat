@echo off
REM Abre el panel de control del sorteo en Microsoft Edge (modo aplicacion, sin barra de direcciones).
REM Si prefiere, tambien puede abrir index.html con doble clic.
set "APP=%~dp0index.html"
set "URL=%APP:\=/%"
start "" msedge --app="file:///%URL%" --start-maximized
if errorlevel 1 start "" "%APP%"
