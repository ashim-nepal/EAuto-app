"""Foundation acceptance tests (spec §22 subset: gates A–D)."""

from tests.conftest import login


def test_live_and_ready(client):
    assert client.get("/api/v1/health/live").status_code == 200
    ready = client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"


def test_public_status_is_generic(client):
    res = client.get("/api/v1/public/service-status")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "available"
    text = res.text.lower()
    for secret_fragment in ("mongodb", "cluster", "password", "collection", "uri"):
        assert secret_fragment not in text


def test_login_generic_failure(client):
    res = client.post("/api/v1/auth/login", json={"email": "demo@eauto.local", "password": "wrong-password"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "invalid_credentials"


def test_me_projects_permission_filtered(client, demo_headers):
    res = client.get("/api/v1/auth/me", headers=demo_headers)
    assert res.status_code == 200
    projects = res.json()["projects"]
    assert [p["id"] for p in projects] == ["project-atmos"]
    assert "device.control.remote" in projects[0]["my_permissions"]


def test_refresh_rotates_and_reuse_revokes(client):
    tokens = login(client, "demo@eauto.local", "DemoUser123!", device_label="rotation-check")
    first_refresh = tokens["refresh_token"]
    res = client.post("/api/v1/auth/refresh", json={"refresh_token": first_refresh})
    assert res.status_code == 200
    second_refresh = res.json()["refresh_token"]
    assert second_refresh != first_refresh
    # Reusing the rotated-out token must be rejected and revoke the session.
    reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": first_refresh})
    assert reuse.status_code == 401
    blocked = client.post("/api/v1/auth/refresh", json={"refresh_token": second_refresh})
    assert blocked.status_code == 401


def test_seven_day_absolute_expiry_enforced_server_side(client):
    # Use a throwaway session so the shared demo session stays valid.
    tokens = login(client, "demo@eauto.local", "DemoUser123!", device_label="expiry-check")
    store = client.app.state.store
    import asyncio
    from datetime import timedelta

    from app.core.security import now_utc

    async def expire():
        await store.update("sessions", tokens["session_id"], {"expires_at": now_utc() - timedelta(minutes=1)})

    asyncio.run(expire())
    res = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert res.status_code == 401


def test_cross_project_isolation(client, demo_headers):
    # The demo user has no grant on a project that does not exist / is not theirs.
    res = client.get("/api/v1/projects/project-atmos", headers=demo_headers)
    assert res.status_code == 200
    res = client.get("/api/v1/projects/some-other-project", headers=demo_headers)
    assert res.status_code in (403, 404)


def test_admin_health_requires_super_admin(client, demo_headers, auth_headers):
    assert client.get("/api/v1/admin/health/database", headers=demo_headers).status_code == 403
    res = client.get("/api/v1/admin/health/database", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["ping"] is True
    assert body["read_check"] is True
    assert body["write_check"] is True
    assert body["provider_metrics"] == "unavailable"


def test_viewer_cannot_command_operator_can(client, auth_headers):
    # Create a viewer user + grant, then confirm command creation is forbidden.
    email = "viewer-check@eauto.local"
    created = client.post(
        "/api/v1/admin/users",
        headers=auth_headers,
        json={"email": email, "password": "ViewerPass123!", "platform_role": "user"},
    )
    assert created.status_code == 201, created.text
    viewer_id = created.json()["id"]
    grant = client.put(
        f"/api/v1/admin/projects/project-atmos/access/{viewer_id}",
        headers=auth_headers,
        json={"preset": "viewer"},
    )
    assert grant.status_code == 200, grant.text

    viewer_tokens = login(client, email, "ViewerPass123!")
    viewer_headers = {"Authorization": f"Bearer {viewer_tokens['access_token']}"}
    res = client.post(
        "/api/v1/devices/device-atmos-001/commands",
        headers=viewer_headers,
        json={"action": "led.green.set", "parameters": {"on": True}},
    )
    assert res.status_code == 403


def test_command_capability_and_ack_flow(client, demo_headers, auth_headers):
    # Register a fresh device so we own its plaintext API key.
    reg = client.post(
        "/api/v1/projects/project-atmos/devices",
        headers=auth_headers,
        json={"device_key": "test-station-ack", "name": "Ack Test Station", "capabilities": ["led.green.set", "temperature.read"]},
    )
    assert reg.status_code == 201, reg.text
    device = reg.json()
    device_id, api_key = device["id"], device["api_key"]

    # Unsupported capability rejected.
    bad = client.post(
        f"/api/v1/devices/{device_id}/commands",
        headers=demo_headers,
        json={"action": "servo.angle.set", "parameters": {"angle_degrees": 90}},
    )
    assert bad.status_code == 422

    # Operator (demo user) creates a pending command.
    cmd = client.post(
        f"/api/v1/devices/{device_id}/commands",
        headers=demo_headers,
        json={"action": "led.green.set", "parameters": {"on": True}},
    )
    assert cmd.status_code == 201, cmd.text
    assert cmd.json()["status"] == "pending"
    command_id = cmd.json()["id"]

    # Wrong device key cannot ack.
    wrong = client.post(f"/api/v1/commands/{command_id}/ack", headers={"X-Device-Key": "nope"}, json={"status": "executed"})
    assert wrong.status_code == 401

    # Correct device key acks as executed.
    ack = client.post(
        f"/api/v1/commands/{command_id}/ack",
        headers={"X-Device-Key": api_key},
        json={"status": "executed", "result": {"on": True}},
    )
    assert ack.status_code == 200, ack.text
    assert ack.json()["status"] == "executed"


def test_telemetry_ingest_history_and_log_boundaries(client, demo_headers, auth_headers):
    reg = client.post(
        "/api/v1/projects/project-atmos/devices",
        headers=auth_headers,
        json={"device_key": "test-station-telemetry", "name": "Telemetry Test", "capabilities": ["temperature.read"]},
    )
    assert reg.status_code == 201, reg.text
    device = reg.json()

    ingest = client.post(
        f"/api/v1/devices/{device['id']}/telemetry",
        headers={"X-Device-Key": device["api_key"]},
        json={"protocol_version": 1, "message_type": "telemetry", "message_id": "t-1", "payload": {"temperature_c": 25.5}},
    )
    assert ingest.status_code == 201, ingest.text

    dup = client.post(
        f"/api/v1/devices/{device['id']}/telemetry",
        headers={"X-Device-Key": device["api_key"]},
        json={"protocol_version": 1, "message_type": "telemetry", "message_id": "t-1", "payload": {"temperature_c": 99.0}},
    )
    assert dup.status_code == 201
    assert dup.json().get("duplicate") is True

    history = client.get("/api/v1/projects/project-atmos/telemetry/history", headers=demo_headers)
    assert history.status_code == 200
    assert history.json()["total"] >= 1

    # Operator lacks logs.delete -> 403 on clear. Super-admin clear must not erase telemetry.
    denied = client.post("/api/v1/projects/project-atmos/logs/clear", headers=demo_headers, json={"confirm": True})
    assert denied.status_code == 403

    cleared = client.post("/api/v1/projects/project-atmos/logs/clear", headers=auth_headers, json={"confirm": True})
    assert cleared.status_code == 200

    after = client.get("/api/v1/projects/project-atmos/telemetry/history", headers=demo_headers)
    assert after.json()["total"] >= 1  # telemetry intact

    audit = client.get("/api/v1/admin/audit-logs", headers=auth_headers)
    assert audit.status_code == 200
    actions = {a["action"] for a in audit.json()["items"]}
    assert "logs.cleared" in actions
