"""Backend control of the serial gateway process (activate / close).

The gateway (device-gateway/serial_gateway.py) is the only bridge between
the Arduino on USB-serial and this API, so it is managed from here instead
of by hand:

  POST /admin/gateway/start   spawn it detached (survives API restarts)
  POST /admin/gateway/stop    terminate it
  GET  /admin/gateway/status  running?, pid, serial ports, log tail

Process tracking uses device-gateway/gateway.pid (written by the gateway
itself and by the spawner), so a gateway started by hand is still seen —
and stoppable — from the backend. The child is spawned with the backend
venv interpreter when present (pyserial lives there; the system python
that happens to serve uvicorn may not have it), detached into its own
process group with output appended to device-gateway/gateway.log.

Note: only ONE process may own the serial port. If the Arduino Serial
Monitor is open, the gateway cannot open COM3 — the log tail in the status
response shows the "Access is denied" retry lines in that case.
"""

import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from app.core.logging import get_logger

log = get_logger("eauto.gatewayctl")

_REPO_ROOT = Path(__file__).resolve().parents[3]  # app/services -> backend -> repo root
GATEWAY_DIR = _REPO_ROOT / "device-gateway"
GATEWAY_SCRIPT = GATEWAY_DIR / "serial_gateway.py"
PIDFILE = GATEWAY_DIR / "gateway.pid"
LOGFILE = GATEWAY_DIR / "gateway.log"
ERRLOGFILE = GATEWAY_DIR / "gateway.err.log"

_proc: subprocess.Popen | None = None
_started_at: datetime | None = None


def _gateway_python() -> str:
    """Prefer the backend venv (has pyserial), like run-gateway.ps1."""
    candidates = [
        _REPO_ROOT / "backend" / ".venv" / "Scripts" / "python.exe",
        _REPO_ROOT / "backend" / ".venv" / "bin" / "python",
    ]
    for cand in candidates:
        if cand.exists():
            return str(cand)
    return sys.executable


def _pid_alive(pid: int | None) -> bool:
    if not pid:
        return False
    if sys.platform == "win32":
        import ctypes

        handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)  # QUERY_LIMITED_INFORMATION
        if handle:
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _read_pidfile() -> int | None:
    try:
        return int(PIDFILE.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return None


def _write_pidfile(pid: int) -> None:
    try:
        PIDFILE.write_text(str(pid), encoding="utf-8")
    except OSError as exc:
        log.warning("could not write gateway pidfile (%s)", type(exc).__name__)


def _clear_pidfile(pid: int | None = None) -> None:
    try:
        if pid is None or _read_pidfile() == pid:
            PIDFILE.unlink(missing_ok=True)
    except OSError:
        pass


def _terminate_pid(pid: int) -> None:
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, timeout=15)
        return
    try:
        os.kill(pid, 15)
    except OSError:
        pass


def _serial_ports() -> list[str]:
    try:
        from serial.tools import list_ports

        return sorted(p.device for p in list_ports.comports())
    except Exception:
        return []


def _log_tail(lines: int = 8) -> list[str]:
    try:
        data = LOGFILE.read_bytes()[-65536:].decode("utf-8", errors="ignore")
        return [ln for ln in data.splitlines() if ln.strip()][-lines:]
    except OSError:
        return []


def gateway_status() -> dict:
    global _proc
    pid: int | None = None
    managed = False
    exit_code = None
    if _proc is not None:
        rc = _proc.poll()
        if rc is None:
            pid, managed = _proc.pid, True
        else:
            exit_code = rc
            _proc = None
    if pid is None:
        file_pid = _read_pidfile()
        if file_pid and _pid_alive(file_pid):
            pid = file_pid
        elif file_pid:
            _clear_pidfile(file_pid)  # stale pidfile from a dead gateway
    return {
        "state": "running" if pid else "stopped",
        "pid": pid,
        "managed_by_backend": managed,
        "started_at": _started_at.isoformat() if (_started_at and pid) else None,
        "exit_code": exit_code,
        "expected_port": os.environ.get("EAUTO_SERIAL_PORT") or "COM3",
        "serial_ports": _serial_ports(),
        "log_tail": _log_tail(),
    }


def start_gateway() -> dict:
    global _proc, _started_at
    status = gateway_status()
    if status["state"] == "running":
        return {**status, "already_running": True}
    if not GATEWAY_SCRIPT.exists():
        raise FileNotFoundError(f"gateway script not found: {GATEWAY_SCRIPT}")

    out = open(LOGFILE, "ab")
    err = open(ERRLOGFILE, "ab")
    try:
        kwargs: dict = {
            "cwd": str(GATEWAY_DIR),
            "stdout": out,
            "stderr": err,
            "stdin": subprocess.DEVNULL,
            "close_fds": True,
        }
        if sys.platform == "win32":
            # Own process group + no console: survives API restarts/reloads.
            kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        else:
            kwargs["start_new_session"] = True
        _proc = subprocess.Popen([_gateway_python(), str(GATEWAY_SCRIPT)], **kwargs)
    finally:
        out.close()
        err.close()
    _started_at = datetime.now(timezone.utc)
    _write_pidfile(_proc.pid)
    log.info("gateway started pid=%s", _proc.pid)
    return {**gateway_status(), "already_running": False}


def stop_gateway() -> dict:
    global _proc, _started_at
    status = gateway_status()
    pid = status["pid"]
    if pid:
        if status["managed_by_backend"] and _proc is not None:
            _proc.terminate()
            try:
                _proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                _proc.kill()
        else:
            _terminate_pid(pid)
        _clear_pidfile(pid)
        _proc = None
        _started_at = None
        log.info("gateway stopped pid=%s", pid)
        return {**gateway_status(), "stopped_pid": pid}
    return {**status, "stopped_pid": None}
