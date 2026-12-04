@echo off
setlocal
cd /d "%~dp0"
echo Writing the untouched bundles back into app.asar.unpacked...
node "%~dp0restore.mjs" || (echo restore FAILED & pause & exit /b 1)
echo.
echo Done. Restart DeepSeek Harness to serve the original bundles.
pause
