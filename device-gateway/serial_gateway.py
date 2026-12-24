"""Arduino Uno USB serial gateway (spec §3.1, Phase 11).

Bridges newline-delimited JSON telemetry from an Arduino over USB serial to
the EAuto API (POST /api/v1/devices/{device_id}/telemetry with X-Device-Key).
Reconnection is best-effort with backoff. This process is NOT part of the
mobile app.

Usage:
  set EAUTO_API_BASE_URL=http://127.0.0.1:8000
  set EAUTO_DEVICE_ID=device-atmos-001
  set EAUTO_DEVICE_KEY=<key shown once at device registration>
  set EAUTO_SERIAL_PORT=COM5
  python serial_gateway.py
"""

import json
import os
import time
import urllib.request

API_BASE = os.environ.get("EAUTO_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
DEVICE_ID = os.environ.get("EAUTO_DEVICE_ID", "")
DEVICE_KEY = os.environ.get("EAUTO_DEVICE_KEY", "")
PORT = os.environ.get("EAUTO_SERIAL_PORT", "COM5")
BAUD = int(os.environ.get("EAUTO_SERIAL_BAUD", "115200"))


def post_telemetry(payload: dict) -> None:
    body = json.dumps({"protocol_version": 1, "message_type": "telemetry", "payload": payload}).encode()
    req = urllib.request.Request(
        f"{API_BASE}/api/v1/devices/{DEVICE_ID}/telemetry",
        data=body,
        headers={"Content-Type": "application/json", "X-Device-Key": DEVICE_KEY},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        print(f"[gateway] telemetry accepted ({resp.status})", flush=True)


def main() -> int:
    if not DEVICE_ID or not DEVICE_KEY:
        print("Set EAUTO_DEVICE_ID and EAUTO_DEVICE_KEY first (key from admin-web device registration).")
        return 2
    try:
        import serial  # pyserial (device-gateway/requirements.txt)
    except ImportError:
        print("pyserial not installed. Run: pip install -r device-gateway/requirements.txt")
        return 2

    backoff = 1
    while True:
        try:
            print(f"[gateway] opening {PORT} @ {BAUD}…", flush=True)
            with serial.Serial(PORT, BAUD, timeout=5) as ser:
                backoff = 1
                while True:
                    line = ser.readline().decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    try:
                        payload = json.loads(line)
                    except json.JSONDecodeError:
                        print(f"[gateway] ignoring invalid JSON line: {line[:120]}", flush=True)
                        continue
                    if not isinstance(payload, dict):
                        print("[gateway] ignoring non-object payload", flush=True)
                        continue
                    try:
                        post_telemetry(payload)
                    except Exception as exc:  # keep bridging; retry next reading
                        print(f"[gateway] upload failed ({type(exc).__name__}); will retry on next reading", flush=True)
        except Exception as exc:
            print(f"[gateway] serial unavailable ({type(exc).__name__}); retrying in {backoff}s", flush=True)
            time.sleep(backoff)
            backoff = min(backoff * 2, 30)


if __name__ == "__main__":
    raise SystemExit(main())
