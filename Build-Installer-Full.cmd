@echo off
chcp 65001 >nul
rem Double-click: installs missing tools, updates from GitHub, builds the Exile Desk installer.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Build-Installer-Full.ps1" %*
echo.
pause
