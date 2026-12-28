"""Liveness + slim-DB policy:

- A silent/unplugged station reads OFFLINE everywhere (stored "online" is
  never trusted); the stale sweep opens ONE offline fault episode.
- Sensor faults are single fault_events episodes with a duration, not one
  log per reading; alerts resolve on recovery.
- Retention deletes routine data older than 24h (raw/10min/hourly tiers,
  info logs, resolved alerts, heartbeats, duplicate device_states) while
  keeping fault episodes, 6-hourly aggregates and warning/error logs.
"""

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

from app.core.security import now_utc
from app.services.maintenance import run_retention_cleanup, sweep_stale_devices
from tests.api.test_atmos import _ingest, _register_device

NOW = datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc)


def _get_device(client, headers, device_id):
    res = client.get(f"/api/v1/devices/{device_id}", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def _faults(store, device_id):
    async def _find():
        rows = await store.find("fault_events", {"device_id": device_id})
        rows.sort(key=lambda r: r["started_at"])
        return rows

    return asyncio.run(_find())


def test_unplugged_station_reads_offline_and_sweep_records_one_fault(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-liveness-001")
    store = client.app.state.store

    # Registered but never seen: offline, and present (offline) in /latest.
    assert _get_device(client, demo_headers, device["id"])["status"] == "offline"
    latest = client.get("/api/v1/projects/project-atmos/telemetry/latest", headers=demo_headers).json()
    mine = [s for s in latest if s["device_id"] == device["id"]][0]
    assert mine["is_live"] is False and mine["device_status"] == "offline"

    # A real reading makes it genuinely online.
    _ingest(client, device, 1)
    assert _get_device(client, demo_headers, device["id"])["status"] == "online"

    # Simulate unplugging 2h ago while the stored flag still says "online"
    # (the exact production bug): reads must report OFFLINE regardless.
    stale_since = now_utc() - timedelta(hours=2)

    async def _make_stale():
        await store.update("devices", device["id"], {"status": "online", "last_seen_at": stale_since})

    asyncio.run(_make_stale())
    assert _get_device(client, demo_headers, device["id"])["status"] == "offline"
    latest = client.get("/api/v1/projects/project-atmos/telemetry/latest", headers=demo_headers).json()
    mine = [s for s in latest if s["device_id"] == device["id"]][0]
    assert mine["is_live"] is False and mine["device_status"] == "offline"
    assert mine["age_seconds"] >= 2 * 3600

    # Sweep flips the stored flag and opens exactly one offline episode
    # starting when the signal was actually lost (last_seen_at).
    summary = asyncio.run(sweep_stale_devices(store, now=now_utc()))
    assert summary["marked_offline"] >= 1 and summary["offline_faults_started"] >= 1
    assert _get_device(client, demo_headers, device["id"])["status"] == "offline"
    faults = _faults(store, device["id"])
    assert len(faults) == 1 and faults[0]["fault_type"] == "offline"
    assert faults[0]["started_at"] == stale_since and faults[0]["ended_at"] is None

    # Re-running the sweep does not duplicate the episode/log.
    summary2 = asyncio.run(sweep_stale_devices(store, now=now_utc()))
    assert summary2["offline_faults_started"] == 0
    assert len(_faults(store, device["id"])) == 1

    # Reconnecting closes the episode with its full duration.
    _ingest(client, device, 2)
    assert _get_device(client, demo_headers, device["id"])["status"] == "online"
    faults = _faults(store, device["id"])
    assert len(faults) == 1 and faults[0]["ended_at"] is not None
    assert faults[0]["duration_seconds"] >= 2 * 3600


def test_foreign_firmware_id_on_shared_port_does_not_activate(client, auth_headers, demo_headers):
    """COM3 is shared across projects: only payloads whose device_id matches
    the registered firmware_device_id ("atmos-001") may activate the station.
    Foreign/missing ids are 422 and must not touch last_seen_at/status."""
    reg = client.post(
        "/api/v1/projects/project-atmos/devices",
        headers=auth_headers,
        json={
            "device_key": "atmos-fw-gate-001",
            "firmware_device_id": "atmos-001",
            "name": "Atmos FW Gate 001",
            "hardware_platform": "Arduino Uno",
            "capabilities": ["temperature.read", "humidity.read"],
        },
    )
    assert reg.status_code == 201, reg.text
    device = reg.json()
    assert device["firmware_device_id"] == "atmos-001"
    assert device["status"] == "offline" and device["last_seen_at"] is None

    def _post(payload, sequence):
        return client.post(
            f"/api/v1/devices/{device['id']}/telemetry",
            headers={"X-Device-Key": device["api_key"]},
            json={"protocol_version": 1, "message_id": f"fwgate-{sequence}", "sequence": sequence, "payload": payload},
        )

    base = {"sequence": 1, "sensor_ok": True, "temperature": 20.0, "humidity": 50.0}
    assert _post({**base, "device_id": "other-project-999"}, 1).status_code == 422
    assert _post(dict(base), 2).status_code == 422  # missing device_id

    after = _get_device(client, demo_headers, device["id"])
    assert after["status"] == "offline" and after["last_seen_at"] is None

    # The genuine firmware id activates it.
    _ingest(client, device, 3)
    after = _get_device(client, demo_headers, device["id"])
    assert after["status"] == "online" and after["last_seen_at"] is not None


def test_sensor_fault_is_one_episode_with_duration(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-faults-001")
    store = client.app.state.store

    _ingest(client, device, 1)
    _ingest(client, device, 2, sensor_ok=False, temperature=20.0)
    _ingest(client, device, 3, sensor_ok=False, temperature=20.0)
    faults = [f for f in _faults(store, device["id"]) if f["fault_type"] == "sensor_error"]
    assert len(faults) == 1 and faults[0]["ended_at"] is None

    alerts = client.get("/api/v1/alerts?project_id=project-atmos", headers=demo_headers).json()
    mine = [a for a in alerts if a.get("device_id") == device["id"]]
    assert len(mine) == 1 and mine[0]["state"] == "active"

    # Recovery closes the episode (with duration) and resolves the alert.
    _ingest(client, device, 4, temperature=20.0)
    faults = [f for f in _faults(store, device["id"]) if f["fault_type"] == "sensor_error"]
    assert len(faults) == 1 and faults[0]["ended_at"] is not None
    assert faults[0]["duration_seconds"] is not None and faults[0]["duration_seconds"] >= 0
    alerts = client.get("/api/v1/alerts?project_id=project-atmos", headers=demo_headers).json()
    mine = [a for a in alerts if a.get("device_id") == device["id"]]
    assert mine[0]["state"] == "resolved" and mine[0].get("resolved_at") is not None


def test_retention_prunes_routine_keeps_faults_and_aggregates(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-retention-001")
    store = client.app.state.store
    old = NOW - timedelta(days=2)
    tag = uuid.uuid4().hex[:6]

    async def _seed():
        base = {"project_id": "project-atmos", "device_id": device["id"]}
        await store.insert("telemetry", {**base, "id": f"old-raw-{tag}", "payload": {}, "received_at": old, "recorded_at": old, "status": "normal"})
        await store.insert("telemetry", {**base, "id": f"new-raw-{tag}", "payload": {}, "received_at": NOW, "recorded_at": NOW, "status": "normal"})
        await store.insert("telemetry_10min", {**base, "id": f"old-10-{tag}", "bucket_start": old, "temperature_c": None, "relative_humidity_pct": None, "sensor_error_count": 0, "samples": 1})
        await store.insert("telemetry_hourly", {**base, "id": f"old-hr-{tag}", "hour_start": old, "temperature_c": None, "relative_humidity_pct": None, "sensor_error_count": 0, "samples": 1})
        await store.insert("telemetry_6hourly", {**base, "id": f"old-6h-{tag}", "block_start": old, "temperature_c": None, "relative_humidity_pct": None, "sensor_error_count": 3, "samples": 10})
        # Legacy duplicate device_states: only the newest must survive.
        for i, ts in enumerate([old, old + timedelta(hours=1), NOW]):
            await store.insert("device_states", {**base, "id": f"state-{tag}-{i}", "payload": {}, "received_at": ts, "recorded_at": ts, "status": "normal"})
        await store.insert("project_logs", {**base, "id": f"log-info-{tag}", "category": "atmos.status", "severity": "info", "message": "routine", "metadata": {}, "created_at": old, "updated_at": old, "deleted_at": None})
        await store.insert("project_logs", {**base, "id": f"log-err-{tag}", "category": "atmos.status", "severity": "error", "message": "fault", "metadata": {}, "created_at": old, "updated_at": old, "deleted_at": None})
        await store.insert("alerts", {**base, "id": f"alert-res-{tag}", "title": "t", "message": "m", "severity": "warning", "state": "resolved", "metadata": {}, "created_at": old})
        await store.insert("alerts", {**base, "id": f"alert-act-{tag}", "title": "t", "message": "m", "severity": "warning", "state": "active", "metadata": {}, "created_at": old})
        await store.insert("system_events", {"id": f"hb-{tag}", "event_type": "worker_heartbeat", "message": "worker alive", "details": {}, "created_at": old})
        await store.insert("fault_events", {**base, "id": f"fault-{tag}", "fault_type": "sensor_error", "severity": "error", "message": "fault", "started_at": old, "last_seen_at": old, "ended_at": old + timedelta(minutes=5), "duration_seconds": 300.0, "occurrences": 7, "created_at": old, "updated_at": old})

    asyncio.run(_seed())
    asyncio.run(run_retention_cleanup(store, now=NOW))

    async def _check():
        assert await store.get("telemetry", f"old-raw-{tag}") is None
        assert await store.get("telemetry", f"new-raw-{tag}") is not None
        assert await store.get("telemetry_10min", f"old-10-{tag}") is None
        assert await store.get("telemetry_hourly", f"old-hr-{tag}") is None
        # 6-hourly aggregates (with error counts) are the long-term record.
        assert await store.get("telemetry_6hourly", f"old-6h-{tag}") is not None
        states = [s for s in await store.find("device_states", {"device_id": device["id"]}) if s["id"].startswith(f"state-{tag}-")]
        assert len(states) == 1 and states[0]["received_at"] == NOW
        assert await store.get("project_logs", f"log-info-{tag}") is None
        assert await store.get("project_logs", f"log-err-{tag}") is not None
        assert await store.get("alerts", f"alert-res-{tag}") is None
        assert await store.get("alerts", f"alert-act-{tag}") is not None
        assert await store.get("system_events", f"hb-{tag}") is None
        fault = await store.get("fault_events", f"fault-{tag}")
        assert fault is not None and fault["duration_seconds"] == 300.0

    asyncio.run(_check())
