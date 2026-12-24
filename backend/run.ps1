# EAuto backend launcher — ALWAYS binds 0.0.0.0 so Expo Go (phone on Wi-Fi) can reach it.
# Usage:  .\run.ps1        (from the backend folder, or by full path from anywhere)
# Do NOT use plain `uvicorn app.main:app --reload` — that binds 127.0.0.1 only
# and the mobile app will never reach the server.
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $root
& "$root\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
