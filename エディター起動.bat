@echo off
rem HTML Slide Editor launcher (double-click to run)
cd /d "%~dp0"
title HTML Slide Editor
set URL=http://localhost:5180/editor/

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install it from https://nodejs.org/
  pause
  exit /b 1
)

rem If the editor is already running, just open the browser
netstat -ano | findstr ":5180" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo The editor is already running. Opening the browser...
  start "" "%URL%"
  timeout /t 3 >nul
  exit /b 0
)

echo Starting the editor...
echo Close this window (or press Ctrl+C) to stop the editor.
echo.
rem Wait a moment for the server to start, then open the browser
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 1; Start-Process '%URL%'"
node server.js
echo.
echo The server has stopped.
pause
