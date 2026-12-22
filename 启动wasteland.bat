@echo off
chcp 65001 >nul
cd /d "%~dp0"
title wasteland - Launcher
echo [wasteland] Building latest source code...
call npm.cmd run build
if errorlevel 1 (
  echo [ERROR] Build failed. See messages above.
  pause
  exit /b 1
)
if exist "%~dp0node_modules\electron\dist\electron.exe" (
  echo [wasteland] Launching latest standalone desktop window...
  start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
  exit /b 0
)
if exist "%~dp0release\win-unpacked\wasteland.exe" (
  echo [wasteland] Launching release\win-unpacked\wasteland.exe...
  start "" "%~dp0release\win-unpacked\wasteland.exe"
  exit /b 0
)
echo [ERROR] Electron runtime not found. Please run: npm.cmd run dist:win
pause
exit /b 1
