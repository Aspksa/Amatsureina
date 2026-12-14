@echo off
setlocal
pushd "%~dp0" || exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "scripts\launch.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo Amatsureina failed. See the diagnostic above and data\core.log if available.
  pause
)
popd
exit /b %RC%
