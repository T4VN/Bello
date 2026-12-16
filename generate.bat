@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [ERROR] Node.js is required to run the Bello generator.
  echo Download Node.js LTS from: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

node scripts\generate.mjs %*
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

echo Tip: Open result\index.html in your browser to play all generated games!
echo.
pause
