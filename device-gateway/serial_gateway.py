"""Arduino Uno (Project Atmos) USB serial gateway — COM3 by default.

Reads one JSON object per line from the Arduino (USB-serial CH340 on COM3),
forwards each reading to the EAuto API with the device API key, and relies on
the backend for dedupe (message_id), status-change logging, and hourly
rollup/pruning (see backend/app/modules/atmos + services/telemetry_rollup.py).

Firmware line example:
  {"device_id":"atmos-001","sequence":7,"uptime_ms":16556,"sensor_ok":true,
   "temperature":16.60,"humidity":55.00,"status":"normal",
   "thresholds":{"temperature_warning":30.0,"temperature_critical":35.0,
                 "humidity_warning":70.0,"humidity_critical":80.0}}

Usage (PowerShell):
  $env:EAUTO_API_BASE_URL="http://127.0.0.1:8000"
  $env:EAUTO_DEVICE_ID="<registered device id from admin-web>"
  $env:EAUTO_DEVICE_KEY="<key shown once at registration>"
  $env:EAUTO_SERIAL_PORT="COM3"
  python serial_gateway.py

This process is NOT part of the mobile app (spec §3.1).
"""

import json
import os
import time
import urllib.request
from datetime import datetime, timezone

API_BASE = os.environ.get("EAUTO_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
DEVICE_ID = os.environ.get("EAUTO_DEVICE_ID", "")
DEVICE_KEY = os.environ.get("EAUTO_DEVICE_KEY", "")
PORT = os.environ.get("EAUTO_SERIAL_PORT", "COM3")
BAUD = int(os.environ.get("EAUTO_SERIAL_BAUD", "115200"))


def parse_lines(raw: str) -> list[dict]:
    """Parse one serial line. Tolerates a single object or a JSON array."""
    raw = raw.strip()
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if isinstance(parsed, dict):
        return [parsed]
    if isinstance(parsed, list):
        return [item for item in parsed if isinstance(item, dict)]
    return []


def to_envelope(payload: dict) -> dict:
    firmware_id = str(payload.get("device_id") or DEVICE_ID)
    sequence = payload.get("sequence")
    message_id = payload.get("message_id")
    if not message_id and sequence is not None:
        message_id = f"{firmware_id}-{sequence}"
    return {
        "protocol_version": 1,
        "message_type": "telemetry",
        "device_id": DEVICE_ID,
        "message_id": message_id,
        "sequence": sequence if isinstance(sequence, int) else None,
        "recorded_at": datetime.now(timezone.utc).isoformat(),
        "payload": payload,
    }


def post_telemetry(payload: dict) -> None:
    body = json.dumps(to_envelope(payload)).encode()
    req = urllib.request.Request(
        f"{API_BASE}/api/v1/devices/{DEVICE_ID}/telemetry",
        data=body,
        headers={"Content-Type": "application/json", "X-Device-Key": DEVICE_KEY},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        print(f"[gateway] telemetry accepted ({resp.status}) seq={payload.get('sequence')}", flush=True)


def main() -> int:
    if not DEVICE_ID or not DEVICE_KEY:
        print("Set EAUTO_DEVICE_ID and EAUTO_DEVICE_KEY first (register the device in admin-web; key shown once).")
        return 2
    try:
        import serial  # pyserial (device-gateway/requirements.txt)
    except ImportError:
        print("pyserial not installed. Run: pip install -r device-gateway/requirements.txt")
        return 2

    backoff = 1
    while True:
        try:
            print(f"[gateway] opening {PORT} @ {BAUD} -> {API_BASE} device={DEVICE_ID}...", flush=True)
            with serial.Serial(PORT, BAUD, timeout=5) as ser:
                backoff = 1
                while True:
                    line = ser.readline().decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    readings = parse_lines(line)
                    if not readings:
                        print(f"[gateway] ignoring invalid line: {line[:120]}", flush=True)
                        continue
                    for payload in readings:
                        try:
                            post_telemetry(payload)
                        except Exception as exc:  # keep bridging; next reading retries
                            print(f"[gateway] upload failed ({type(exc).__name__}); will retry on next reading", flush=True)
        except Exception as exc:
            print(f"[gateway] serial unavailable ({type(exc).__name__}); retrying in {backoff}s", flush=True)
            time.sleep(backoff)
            backoff = min(backoff * 2, 30)


if __name__ == "__main__":
    raise SystemExit(main())
