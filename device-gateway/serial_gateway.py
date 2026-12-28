"""Arduino Uno (Project Atmos) USB serial gateway - COM3 @ 9600 by default.

Reads one JSON object per line from the Arduino (USB-serial CH340 on COM3),
forwards each reading to the EAuto API with the device API key, and relies on
the backend for dedupe (message_id), status-change logging, and hourly
rollup/pruning (see backend/app/modules/atmos + services/telemetry_rollup.py).
Readings are never silently lost: failed uploads stay in an in-memory retry
queue and are re-sent until the backend accepts them.

Firmware line example (9600 baud, newline terminated):
  {"device_id":"atmos-001","sequence":7,"uptime_ms":16556,"sensor_ok":true,
   "temperature":16.60,"humidity":55.00,"status":"normal",
   "thresholds":{"temperature_warning":30.0,"temperature_critical":35.0,
                 "humidity_warning":70.0,"humidity_critical":80.0}}

Configuration (precedence: environment variables > device-gateway/.env file
> defaults):
  EAUTO_API_BASE_URL   (default http://127.0.0.1:8000)
  EAUTO_DEVICE_ID      registered device id from admin-web (required)
  EAUTO_DEVICE_KEY     device API key shown once at registration (required)
  EAUTO_SERIAL_PORT    (default COM3)
  EAUTO_SERIAL_BAUD    (default 9600 - the Atmos firmware speed)
  EAUTO_FIRMWARE_DEVICE_ID
                       only forward readings whose payload "device_id"
                       equals this (default "atmos-001"). COM3 may be shared
                       with other projects' boards — their readings are
                       ignored here and never reach (or falsely activate)
                       this device in the backend.

Usage (PowerShell):
  powershell -File device-gateway/run-gateway.ps1
or directly:
  $env:EAUTO_DEVICE_ID="device-atmos-001"; $env:EAUTO_DEVICE_KEY="<key>"
  python serial_gateway.py

Note: only ONE process may own COM3. If the Arduino IDE Serial Monitor is
open on the same port, the port stays locked ("Access is denied") - close
the Serial Monitor tab; this gateway keeps retrying and recovers alone.

This process is NOT part of the mobile app (spec 3.1).
"""

import atexit
import json
import os
import time
import urllib.error
import urllib.request
from collections import deque
from datetime import datetime, timezone
from pathlib import Path


def load_dotenv(path: Path) -> dict:
    values = {}
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    except OSError:
        pass
    return values


_FILE_CFG = load_dotenv(Path(__file__).resolve().parent / ".env")


def cfg(name: str, default: str = "") -> str:
    return os.environ.get(name) or _FILE_CFG.get(name) or default


API_BASE = cfg("EAUTO_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
DEVICE_ID = cfg("EAUTO_DEVICE_ID")
DEVICE_KEY = cfg("EAUTO_DEVICE_KEY")
PORT = cfg("EAUTO_SERIAL_PORT", "COM3")
BAUD = int(cfg("EAUTO_SERIAL_BAUD", "9600"))
# Firmware identity expected on this port (payload "device_id" field).
EXPECTED_FIRMWARE_DEVICE_ID = cfg("EAUTO_FIRMWARE_DEVICE_ID", "atmos-001")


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


def reading_matches(payload: dict) -> bool:
    """True only for readings from THIS station's firmware on the shared port."""
    return str(payload.get("device_id") or "") == EXPECTED_FIRMWARE_DEVICE_ID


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
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            print(f"[gateway] telemetry accepted ({resp.status}) seq={payload.get('sequence')}", flush=True)
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", errors="ignore")[:200]
        except Exception:
            pass
        raise RuntimeError(f"HTTP {exc.code} {detail}".strip()) from exc


def check_backend() -> None:
    try:
        with urllib.request.urlopen(f"{API_BASE}/api/v1/public/service-status", timeout=5) as resp:
            print(f"[gateway] backend reachable ({resp.status}) at {API_BASE}", flush=True)
    except Exception as exc:
        print(f"[gateway] WARNING backend not reachable at {API_BASE} ({type(exc).__name__}); readings will queue and retry", flush=True)


def flush_pending(pending: deque) -> None:
    while pending:
        payload = pending[0]
        try:
            post_telemetry(payload)
        except Exception as exc:
            print(f"[gateway] upload failed ({exc}); {len(pending)} reading(s) queued, will retry", flush=True)
            return
        pending.popleft()


PIDFILE = Path(__file__).resolve().parent / "gateway.pid"


def _write_pidfile() -> None:
    try:
        PIDFILE.write_text(str(os.getpid()), encoding="utf-8")
    except OSError:
        pass


def _remove_pidfile() -> None:
    try:
        if PIDFILE.read_text(encoding="utf-8").strip() == str(os.getpid()):
            PIDFILE.unlink(missing_ok=True)
    except OSError:
        pass


def main() -> int:
    if not DEVICE_ID or not DEVICE_KEY:
        print("Set EAUTO_DEVICE_ID and EAUTO_DEVICE_KEY (env vars or device-gateway/.env); "
              "register the device in admin-web, the key is shown once at registration.")
        return 2
    # Backend gateway control (app/services/gateway_control.py) tracks us by
    # this pidfile, whoever launched us.
    _write_pidfile()
    atexit.register(_remove_pidfile)
    try:
        import serial  # pyserial (device-gateway/requirements.txt)
    except ImportError:
        print("pyserial not installed. Run: pip install -r device-gateway/requirements.txt")
        return 2

    check_backend()
    pending: deque = deque()
    backoff = 1
    while True:
        try:
            print(f"[gateway] opening {PORT} @ {BAUD} -> {API_BASE} device={DEVICE_ID}...", flush=True)
            with serial.Serial(PORT, BAUD, timeout=1) as ser:
                backoff = 1
                print(f"[gateway] listening on {PORT} @ {BAUD} (waiting for Atmos JSON lines)", flush=True)
                text_buf = ""
                last_flush = time.monotonic()
                while True:
                    chunk = ser.read(512)
                    if chunk:
                        text_buf += chunk.decode("utf-8", errors="ignore")
                        while "\n" in text_buf:
                            line, text_buf = text_buf.split("\n", 1)
                            line = line.strip()
                            if not line:
                                continue
                            readings = parse_lines(line)
                            if not readings:
                                print(f"[gateway] ignoring invalid line: {line[:120]}", flush=True)
                                continue
                            for payload in readings:
                                if not reading_matches(payload):
                                    print(f"[gateway] ignoring reading for other device_id={payload.get('device_id')!r} "
                                          f"(expected {EXPECTED_FIRMWARE_DEVICE_ID!r} on {PORT})", flush=True)
                                    continue
                                pending.append(payload)
                    flush_pending(pending)
                    now = time.monotonic()
                    if now - last_flush >= 2:
                        last_flush = now
                        flush_pending(pending)
        except Exception as exc:
            hint = ""
            if "denied" in str(exc).lower() or "PermissionError" in type(exc).__name__:
                hint = " (port locked - close the Arduino IDE Serial Monitor / any other serial app)"
            print(f"[gateway] serial unavailable ({type(exc).__name__}: {exc}){hint}; retrying in {backoff}s", flush=True)
            time.sleep(backoff)
            backoff = min(backoff * 2, 30)


if __name__ == "__main__":
    raise SystemExit(main())
