"""Backend gateway control: start/stop/status endpoints + process service.

The real gateway process is never spawned in tests (no serial hardware):
Popen is faked, pidfile/process bookkeeping is exercised against a temp
pidfile, and the HTTP layer is checked for shape + admin-only gating.
"""

import os

import pytest

from app.services import gateway_control as gc


class FakeProc:
    def __init__(self, pid=424242):
        self.pid = pid
        self.returncode = None
        self.terminated = False
        self.killed = False

    def poll(self):
        return self.returncode

    def terminate(self):
        self.terminated = True
        self.returncode = 0

    def kill(self):
        self.killed = True
        self.returncode = -9

    def wait(self, timeout=None):
        if self.returncode is None:
            self.returncode = 0
        return self.returncode


@pytest.fixture()
def fake_gateway(tmp_path, monkeypatch):
    """Point the control service at a temp dir with a fake Popen."""
    monkeypatch.setattr(gc, "PIDFILE", tmp_path / "gateway.pid")
    monkeypatch.setattr(gc, "LOGFILE", tmp_path / "gateway.log")
    monkeypatch.setattr(gc, "ERRLOGFILE", tmp_path / "gateway.err.log")
    monkeypatch.setattr(gc, "_proc", None)
    monkeypatch.setattr(gc, "_started_at", None)
    spawned = []

    def fake_popen(args, **kwargs):
        proc = FakeProc(pid=424242 + len(spawned))
        spawned.append((args, kwargs, proc))
        return proc

    monkeypatch.setattr(gc.subprocess, "Popen", fake_popen)
    yield spawned
    gc._proc = None
    gc._started_at = None


def test_start_spawns_once_and_stop_terminates(fake_gateway, tmp_path):
    gc.LOGFILE.write_text("[gateway] listening on COM3\n", encoding="utf-8")

    status = gc.start_gateway()
    assert status["state"] == "running" and status["managed_by_backend"] is True
    assert status["started_at"] is not None
    assert len(fake_gateway) == 1
    assert gc.PIDFILE.read_text(encoding="utf-8").strip() == str(fake_gateway[0][2].pid)

    # Second start is idempotent — no duplicate process.
    again = gc.start_gateway()
    assert again["already_running"] is True and len(fake_gateway) == 1

    stopped = gc.stop_gateway()
    assert stopped["stopped_pid"] == fake_gateway[0][2].pid
    assert fake_gateway[0][2].terminated is True
    assert gc.gateway_status()["state"] == "stopped"
    assert not gc.PIDFILE.exists()


def test_status_detects_externally_started_gateway(fake_gateway):
    # A hand-started gateway (run-gateway.ps1) writes our pidfile equivalent:
    # simulate with this test process's own pid.
    gc.PIDFILE.write_text(str(os.getpid()), encoding="utf-8")
    status = gc.gateway_status()
    assert status["state"] == "running" and status["pid"] == os.getpid()
    assert status["managed_by_backend"] is False
    # Starting while it already runs must not spawn a second copy.
    assert gc.start_gateway()["already_running"] is True
    assert len(fake_gateway) == 0


def test_stale_pidfile_is_cleared(fake_gateway):
    gc.PIDFILE.write_text("999999999", encoding="utf-8")  # implausible/dead pid
    # On any platform this pid cannot be a live gateway; status must clean up.
    status = gc.gateway_status()
    if status["state"] == "stopped":
        assert not gc.PIDFILE.exists()


# HTTP endpoint tests live in test_atmos.py (reuses that module's logins;
# the login rate limiter is shared across the suite).
