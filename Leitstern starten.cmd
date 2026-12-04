@echo off
rem Startet Leitstern lokal auf http://localhost:8000 und oeffnet den Browser.
rem Dieses Fenster offen lassen, solange du Leitstern benutzt.
cd /d "%~dp0"
title Leitstern (localhost:8000) - Fenster offen lassen
echo.
echo  Leitstern laeuft auf http://localhost:8000
echo  Dieses Fenster offen lassen. Zum Beenden einfach schliessen.
echo.
start "" "http://localhost:8000/"
python -m http.server 8000 --bind 127.0.0.1
if errorlevel 1 (
  echo.
  echo  Python wurde nicht gefunden oder Port 8000 ist belegt.
  pause
)
