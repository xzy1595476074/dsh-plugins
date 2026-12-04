@echo off
setlocal
cd /d "%~dp0"
echo [1/2] verify patch set offline...
node "%~dp0verify.mjs" || (echo verify FAILED, nothing written & pause & exit /b 1)
echo.
echo [2/2] write patched bundles into app.asar.unpacked...
node "%~dp0patch.mjs" || (echo patch FAILED & pause & exit /b 1)
echo.
echo Done. Restart DeepSeek Harness to load the patched bundles.
pause
