"""Project Atmos: normalisation, status-change-only logs/alerts, hourly rollup, export."""

import asyncio
from datetime import datetime, timedelta, timezone

from tests.conftest import login


def _register_device(client, auth_headers, device_key):
    reg = client.post(
        "/api/v1/projects/project-atmos/devices",
        headers=auth_headers,
        json={
            "device_key": device_key,
            "name": f"Atmos {device_key}",
            "hardware_platform": "Arduino Uno",
            "capabilities": ["temperature.read", "humidity.read", "led.green.set", "buzzer.set", "status.read"],
        },
    )
    assert reg.status_code == 201, reg.text
    return reg.json()


def _ingest(client, device, sequence, **overrides):
    payload = {
        "device_id": "atmos-001",
        "sequence": sequence,
        "uptime_ms": sequence * 2500,
        "sensor_ok": True,
        "temperature": 17.0,
        "humidity": 55.0,
        "status": "normal",
        "thresholds": {
            "temperature_warning": 30.0,
            "temperature_critical": 35.0,
            "humidity_warning": 70.0,
            "humidity_critical": 80.0,
        },
    }
    payload.update(overrides)
    res = client.post(
        f"/api/v1/devices/{device['id']}/telemetry",
        headers={"X-Device-Key": device["api_key"]},
        json={"protocol_version": 1, "message_id": f"atmos-001-{sequence}", "sequence": sequence, "payload": payload},
    )
    assert res.status_code == 201, res.text
    return res.json()


def _atmos_logs(client, headers, device_id):
    res = client.get("/api/v1/projects/project-atmos/logs?category=atmos.status&page_size=200", headers=headers)
    assert res.status_code == 200, res.text
    return [log for log in res.json()["items"] if log.get("device_id") == device_id]


def test_atmos_normalisation_and_status_change_only_logging(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-logic-001")

    # First normal reading: canonical fields present, NO log (no change/error).
    first = _ingest(client, device, 1)
    assert first["payload"]["temperature_c"] == 17.0
    assert first["payload"]["relative_humidity_pct"] == 55.0
    assert first["status"] == "normal"
    assert _atmos_logs(client, demo_headers, device["id"]) == []

    # Steady normal readings stay silent.
    _ingest(client, device, 2, temperature=18.0)
    _ingest(client, device, 3, temperature=19.0)
    assert _atmos_logs(client, demo_headers, device["id"]) == []

    # Transition to warning: exactly one log + one alert.
    _ingest(client, device, 4, temperature=31.0)
    logs = _atmos_logs(client, demo_headers, device["id"])
    assert len(logs) == 1 and logs[0]["severity"] == "warning"
    alerts = client.get("/api/v1/alerts?project_id=project-atmos", headers=demo_headers).json()
    device_alerts = [a for a in alerts if a.get("device_id") == device["id"]]
    assert len(device_alerts) == 1 and device_alerts[0]["state"] == "active"

    # Still warning (changed value, same status): no new log/alert.
    _ingest(client, device, 5, temperature=32.0)
    assert len(_atmos_logs(client, demo_headers, device["id"])) == 1
    alerts = client.get("/api/v1/alerts?project_id=project-atmos", headers=demo_headers).json()
    assert len([a for a in alerts if a.get("device_id") == device["id"]]) == 1

    # Critical transition: new error log + alert.
    _ingest(client, device, 6, temperature=36.0)
    logs = _atmos_logs(client, demo_headers, device["id"])
    assert len(logs) == 2 and logs[0]["severity"] == "error"

    # Sensor fault transition.
    _ingest(client, device, 7, sensor_ok=False, temperature=20.0)
    logs = _atmos_logs(client, demo_headers, device["id"])
    assert len(logs) == 3

    # Recovery to normal: info log, no new alert.
    _ingest(client, device, 8, temperature=20.0)
    logs = _atmos_logs(client, demo_headers, device["id"])
    assert len(logs) == 4 and logs[0]["severity"] == "info"
    alerts = client.get("/api/v1/alerts?project_id=project-atmos", headers=demo_headers).json()
    assert len([a for a in alerts if a.get("device_id") == device["id"]]) == 3

    # Latest state carries status + thresholds for dashboards.
    latest = client.get("/api/v1/projects/project-atmos/telemetry/latest", headers=demo_headers).json()
    mine = [s for s in latest if s["device_id"] == device["id"]][0]
    assert mine["status"] == "normal"
    assert mine["thresholds"]["temperature_critical"] == 35.0


def test_hourly_rollup_averages_and_prunes_raw(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-rollup-001")
    store = client.app.state.store
    hour = datetime(2026, 12, 20, 10, tzinfo=timezone.utc)

    async def seed_raw():
        for i, (temp, hum) in enumerate([(20.0, 50.0), (22.0, 54.0), (24.0, 58.0)]):
            await store.insert(
                "telemetry",
                {
                    "id": f"raw-{device['id']}-{i}",
                    "project_id": "project-atmos",
                    "device_id": device["id"],
                    "protocol_version": 1,
                    "message_id": f"raw-{i}",
                    "sequence": i,
                    "payload": {"temperature": temp, "humidity": hum, "sensor_ok": True},
                    "source": "device",
                    "recorded_at": hour + timedelta(minutes=i * 10),
                    "received_at": hour + timedelta(minutes=i * 10),
                    "status": "normal",
                    "sensor_ok": True,
                },
            )

    asyncio.run(seed_raw())

    # Viewer/operator without telemetry.export cannot trigger rollup/export.
    assert client.post("/api/v1/projects/project-atmos/telemetry/rollup", headers=demo_headers).status_code == 403

    summary = client.post("/api/v1/projects/project-atmos/telemetry/rollup", headers=auth_headers).json()
    assert summary["hours_rolled"] >= 1
    assert summary["tenmin_rolled"] >= 3
    assert summary["sixhourly_rolled"] >= 1

    # Ladder result for the seeded past day: everything finer than the
    # 6-hourly tier has been averaged up and deleted (4 records/day kept).
    six = client.get(f"/api/v1/projects/project-atmos/telemetry/sixhourly?device_id={device['id']}", headers=demo_headers).json()
    assert six["total"] == 1
    record = six["items"][0]
    assert record["samples"] == 3
    assert record["temperature_c"]["avg"] == 22.0
    assert record["temperature_c"]["min"] == 20.0
    assert record["temperature_c"]["max"] == 24.0
    assert record["relative_humidity_pct"]["avg"] == 54.0

    hourly = client.get(f"/api/v1/projects/project-atmos/telemetry/hourly?device_id={device['id']}", headers=demo_headers).json()
    assert hourly["total"] == 0  # promoted into the 6-hourly tier, then deleted
    tenmin = client.get(f"/api/v1/projects/project-atmos/telemetry/tenmin?device_id={device['id']}", headers=demo_headers).json()
    assert tenmin["total"] == 0  # promoted into hourly, then deleted
    history = client.get(f"/api/v1/projects/project-atmos/telemetry/history?device_id={device['id']}", headers=demo_headers).json()
    assert history["total"] == 0  # raw 15s rows deleted after 10-min rollup

    # Unified series over the seeded day resolves to the 6-hourly tier.
    series = client.get(
        f"/api/v1/projects/project-atmos/telemetry/series?device_id={device['id']}&from=2026-12-20T00:00:00Z&to=2026-12-21T00:00:00Z&granularity=auto",
        headers=demo_headers,
    ).json()
    assert series["granularity"] == "6hourly"
    assert series["total"] == 1 and series["items"][0]["temperature_c"] == 22.0

    # Re-running is idempotent (no double-count, no error).
    client.post("/api/v1/projects/project-atmos/telemetry/rollup", headers=auth_headers)
    six2 = client.get(f"/api/v1/projects/project-atmos/telemetry/sixhourly?device_id={device['id']}", headers=demo_headers).json()
    assert six2["total"] == 1 and six2["items"][0]["samples"] == 3


def test_ingest_throttle_keeps_one_record_per_15s(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-throttle-001")

    first = _ingest(client, device, 1, temperature=17.0)
    assert first["payload"]["temperature_c"] == 17.0

    # Same-status reading inside the 15s window is accepted but not stored.
    second = _ingest(client, device, 2, temperature=18.0)
    assert second.get("throttled") is True

    history = client.get(f"/api/v1/projects/project-atmos/telemetry/history?device_id={device['id']}", headers=demo_headers).json()
    assert history["total"] == 1

    # A status transition inside the window is always stored.
    _ingest(client, device, 3, temperature=31.0)
    history = client.get(f"/api/v1/projects/project-atmos/telemetry/history?device_id={device['id']}", headers=demo_headers).json()
    assert history["total"] == 2

    # Latest state exposes live/sensor flags for dashboards.
    latest = client.get("/api/v1/projects/project-atmos/telemetry/latest", headers=demo_headers).json()
    mine = [s for s in latest if s["device_id"] == device["id"]][0]
    assert mine["is_live"] is True
    assert mine["sensor_active"] is True
    assert mine["status"] == "warning"


def test_telemetry_export_permissions_and_content(client, auth_headers, demo_headers):
    device = _register_device(client, auth_headers, "atmos-export-001")
    _ingest(client, device, 1, temperature=21.0)

    # Operator preset has no telemetry.export.
    assert client.get("/api/v1/projects/project-atmos/telemetry/export?format=csv", headers=demo_headers).status_code == 403

    csv_res = client.get(f"/api/v1/projects/project-atmos/telemetry/export?format=csv&granularity=raw&device_id={device['id']}", headers=auth_headers)
    assert csv_res.status_code == 200
    assert "temperature_c" in csv_res.text
    assert "21.0" in csv_res.text

    client.post(f"/api/v1/projects/project-atmos/telemetry/rollup?include_current=true&device_id={device['id']}", headers=auth_headers)
    hourly_csv = client.get(f"/api/v1/projects/project-atmos/telemetry/export?format=csv&granularity=hourly&device_id={device['id']}", headers=auth_headers)
    assert hourly_csv.status_code == 200
    assert "hour_start" in hourly_csv.text and "temperature_c_avg" in hourly_csv.text

    as_json = client.get(f"/api/v1/projects/project-atmos/telemetry/export?format=json&granularity=hourly&device_id={device['id']}", headers=auth_headers)
    assert as_json.status_code == 200
    assert isinstance(as_json.json(), list)


def test_gateway_endpoints_admin_only_and_shape(client, auth_headers, demo_headers):
    # Serial gateway control (/admin/gateway/*) is admin-only; shape is stable
    # regardless of whether a gateway happens to be running on this machine.
    assert client.get("/api/v1/admin/gateway/status", headers=demo_headers).status_code == 403
    assert client.post("/api/v1/admin/gateway/start", headers=demo_headers).status_code == 403
    assert client.post("/api/v1/admin/gateway/stop", headers=demo_headers).status_code == 403

    res = client.get("/api/v1/admin/gateway/status", headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["state"] in ("running", "stopped")
    assert "pid" in body and "serial_ports" in body and "log_tail" in body
    assert body["expected_port"]


def test_unassigned_user_cannot_read_atmos_telemetry(client, auth_headers):
    email = "atmos-outsider@eauto.local"
    created = client.post(
        "/api/v1/admin/users",
        headers=auth_headers,
        json={"email": email, "password": "FlowCheck@123", "platform_role": "user"},
    )
    assert created.status_code == 201, created.text
    tokens = login(client, email, "FlowCheck@123")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert client.get("/api/v1/projects/project-atmos/telemetry/hourly", headers=headers).status_code == 403
    assert client.get("/api/v1/projects/project-atmos/telemetry/latest", headers=headers).status_code == 403
