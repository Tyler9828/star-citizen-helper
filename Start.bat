@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found.
  echo Install Python 3.12 or newer from python.org, then run Start.bat again.
  pause
  exit /b 1
)

python -m app.server %*
if errorlevel 1 (
  echo.
  echo The app stopped with an error. Read the lines above.
  pause
)
