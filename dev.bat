@echo off
setlocal
cd /d "%~dp0"
echo ===================================================
echo   Launching NYX Desktop Development Environment...
echo ===================================================
call pnpm dev:desktop
endlocal
