@echo off
setlocal
chcp 65001 >nul
set "PROMPTER_APP_ROOT=%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run Prompter.
  echo Install Node 22.19 or newer, then run this again.
  exit /b 1
)

if "%~1"=="" goto tui
if /i "%~1"=="--tui" goto tui
if /i "%~1"=="-r" goto history
if /i "%~1"=="--history" goto history
if /i "%~1"=="--resume" goto history

node "%~dp0tui\src\cli.ts" %*
exit /b %ERRORLEVEL%

:tui
node "%~dp0tui\src\main.ts"
exit /b %ERRORLEVEL%

:history
node "%~dp0tui\src\main.ts" --history
exit /b %ERRORLEVEL%
