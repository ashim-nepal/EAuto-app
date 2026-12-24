"""Password policy + forced-change + super-admin reset flows (triple-checked)."""

from tests.conftest import login


def _make_user(client, auth_headers, email):
    res = client.post(
        "/api/v1/admin/users",
        headers=auth_headers,
        json={"email": email, "password": "FlowCheck@123", "platform_role": "user"},
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_forced_change_flow_and_triple_checks(client, auth_headers):
    user = _make_user(client, auth_headers, "flow-check@eauto.local")

    # Super-admin resets to a temporary password -> forced change at next sign-in.
    reset = client.post(
        f"/api/v1/admin/users/{user['id']}/reset-password",
        headers=auth_headers,
        json={"new_password": "TempReset@123", "confirm_new_password": "TempReset@123"},
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["must_change_password"] is True

    tokens = login(client, "flow-check@eauto.local", "TempReset@123")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    # Second session that must be revoked by the password change.
    other = login(client, "flow-check@eauto.local", "TempReset@123", device_label="second-device")

    # Locked out of normal endpoints while must_change_password is set...
    blocked = client.get("/api/v1/projects", headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "password_change_required"
    # ...but /me still works so clients can render the forced-change screen.
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["user"]["must_change_password"] is True

    def change(**overrides):
        body = {
            "current_password": "TempReset@123",
            "confirm_current_password": "TempReset@123",
            "new_password": "MyNewPass@123",
            "confirm_new_password": "MyNewPass@123",
        }
        body.update(overrides)
        return client.post("/api/v1/auth/change-password", headers=headers, json=body)

    # Check 1: re-entered current password must match exactly.
    assert change(confirm_current_password="different") .status_code == 422
    # Check 2: current password must verify against the stored hash.
    wrong_current = change(current_password="NotThePassword@1", confirm_current_password="NotThePassword@1")
    assert wrong_current.status_code == 401
    # Check 3a: new password confirmation must match.
    assert change(confirm_new_password="MyNewPass@124").status_code == 422
    # Check 3b: strict policy (length/complexity) — 12 chars but no upper/digit/symbol.
    weak = change(new_password="weakpassword", confirm_new_password="weakpassword")
    assert weak.status_code == 422
    assert weak.json()["error"]["code"] == "weak_password"
    # Check 3c: new password must differ from current.
    reused = change(new_password="TempReset@123", confirm_new_password="TempReset@123")
    assert reused.status_code == 422

    ok = change()
    assert ok.status_code == 200, ok.text
    assert ok.json()["user"]["must_change_password"] is False

    # Unlocked now; old temporary password no longer works.
    assert client.get("/api/v1/projects", headers=headers).status_code == 200
    old_login = client.post("/api/v1/auth/login", json={"email": "flow-check@eauto.local", "password": "TempReset@123"})
    assert old_login.status_code == 401
    new_login = login(client, "flow-check@eauto.local", "MyNewPass@123")
    assert new_login["user"]["must_change_password"] is False

    # The other pre-change session was revoked.
    revoked = client.post("/api/v1/auth/refresh", json={"refresh_token": other["refresh_token"]})
    assert revoked.status_code == 401


def test_reset_requires_super_admin_and_matching_confirm(client, auth_headers, demo_headers):
    user = _make_user(client, auth_headers, "reset-check@eauto.local")

    # Normal user cannot reset passwords.
    denied = client.post(
        f"/api/v1/admin/users/{user['id']}/reset-password",
        headers=demo_headers,
        json={"new_password": "TempReset@123", "confirm_new_password": "TempReset@123"},
    )
    assert denied.status_code == 403

    # Super-admin reset still re-checks confirmation + policy server-side.
    mismatch = client.post(
        f"/api/v1/admin/users/{user['id']}/reset-password",
        headers=auth_headers,
        json={"new_password": "TempReset@123", "confirm_new_password": "TempReset@124"},
    )
    assert mismatch.status_code == 422

    weak = client.post(
        f"/api/v1/admin/users/{user['id']}/reset-password",
        headers=auth_headers,
        json={"new_password": "short", "confirm_new_password": "short"},
    )
    assert weak.status_code in (422,)


def test_create_user_rejects_weak_password(client, auth_headers):
    res = client.post(
        "/api/v1/admin/users",
        headers=auth_headers,
        json={"email": "weak-check@eauto.local", "password": "weak", "platform_role": "user"},
    )
    assert res.status_code == 422
