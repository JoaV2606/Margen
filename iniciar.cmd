@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 24 ? 1 : 0)" >nul 2>&1
if errorlevel 1 (
  echo Margen necesita Node.js 24 o superior en el PATH.
  pause
  exit /b 1
)
node server.mjs --open
if errorlevel 1 pause
