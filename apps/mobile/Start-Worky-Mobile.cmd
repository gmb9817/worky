@echo off
setlocal
cd /d "%~dp0"
node build.mjs
if errorlevel 1 goto failed
echo [1] PC browser or private HTTPS
echo [2] Galaxy USB (one authorized USB device)
choice /c 12 /n /m "Connection (1/2): "
if errorlevel 2 (
  node --experimental-strip-types server/launch.mjs --usb
) else (
  node --experimental-strip-types server/launch.mjs
)
if not errorlevel 1 exit /b
:failed
echo Check apps/mobile/README.md
pause
