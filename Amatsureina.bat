@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or newer is required.
  goto :fail
)
node scripts\build.mjs
if errorlevel 1 goto :fail
where py >nul 2>nul
if errorlevel 1 (
  python -m backend.server
) else (
  py -3 -m backend.server
)
if errorlevel 1 goto :fail
popd
exit /b 0
:fail
echo Amatsureina failed to start. See the error above.
pause
popd
exit /b 1
