# EAuto serial gateway launcher (Project Atmos, Arduino Uno on COM3).
#
# Foreground run (Ctrl+C to stop):
#   powershell -ExecutionPolicy Bypass -File device-gateway/run-gateway.ps1
#
# Background run writing device-gateway/gateway.log:
#   Start-Process powershell -ArgumentList '-ExecutionPolicy','Bypass','-File','device-gateway/run-gateway.ps1' -WindowStyle Hidden
#
# Configuration lives in device-gateway/.env (gitignored) or environment
# variables. Using `python` from PATH if the backend venv is absent.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$venvPy = Join-Path $root 'backend\.venv\Scripts\python.exe'
$py = if (Test-Path -LiteralPath $venvPy) { $venvPy } else { 'python' }

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.env'))) {
  Write-Warning 'device-gateway/.env not found - set EAUTO_DEVICE_ID / EAUTO_DEVICE_KEY in it or as env vars.'
}
Write-Host "[gateway] launching with $py (COM3/9600 defaults; see device-gateway/.env)"
& $py (Join-Path $PSScriptRoot 'serial_gateway.py')
