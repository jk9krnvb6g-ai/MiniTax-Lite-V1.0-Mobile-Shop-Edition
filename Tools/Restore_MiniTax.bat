@echo off
chcp 65001 >nul
setlocal
set "SCRIPT_DIR=%~dp0"
if exist "%SCRIPT_DIR%MiniTax.exe" (
  set "MINITAX_ROOT=%SCRIPT_DIR%"
) else (
  for %%I in ("%SCRIPT_DIR%..") do set "MINITAX_ROOT=%%~fI"
)
set "PS_ENGINE=%SCRIPT_DIR%MiniTaxMaintenance.ps1"
if not exist "%PS_ENGINE%" set "PS_ENGINE=%MINITAX_ROOT%\Tools\MiniTaxMaintenance.ps1"
set "PKG_ARG="
if not "%~1"=="" set "PKG_ARG=-PackagePath "%~1""
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%PS_ENGINE%" -Action Restore -PortableRoot "%MINITAX_ROOT%" %PKG_ARG%
set "EXIT_CODE=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %EXIT_CODE%
