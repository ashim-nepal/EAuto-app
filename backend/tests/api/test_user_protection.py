"""Super-admin protection (no disable/demote/delete) + delete-user flow."""

from tests.conftest import login


def _super_id(client, auth_headers):
    me = client.get("/api/v1/auth/me", headers=auth_headers)
    assert me.status_code == 200, me.text
    return me.json()["user"]["id"]


def _make_user(client, auth_headers, email):
    res = client.post(
        "/api/v1/admin/users",
        headers=auth_headers,
        json={"email": email, "password": "FlowCheck@123", "platform_role": "user"},
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_super_admin_cannot_be_disabled_demoted_or_deleted(client, auth_headers):
    super_id = _super_id(client, auth_headers)

    disabled = client.post(f"/api/v1/admin/users/{super_id}/disable", headers=auth_headers)
    assert disabled.status_code == 403
    assert disabled.json()["error"]["code"] == "protected_super_admin"

    patched = client.patch(f"/api/v1/admin/users/{super_id}", headers=auth_headers, json={"status": "disabled"})
    assert patched.status_code == 403

    demoted = client.patch(f"/api/v1/admin/users/{super_id}", headers=auth_headers, json={"platform_role": "user"})
    assert demoted.status_code == 403

    deleted = client.delete(f"/api/v1/admin/users/{super_id}", headers=auth_headers)
    assert deleted.status_code == 403
    assert deleted.json()["error"]["code"] == "protected_super_admin"

    # Still fully usable afterwards.
    me = client.get("/api/v1/auth/me", headers=auth_headers)
    assert me.status_code == 200
    assert me.json()["user"]["status"] == "active"


def test_delete_normal_user_cascades(client, auth_headers):
    user = _make_user(client, auth_headers, "delete-check@eauto.local")
    grant = client.put(
        f"/api/v1/admin/projects/project-atmos/access/{user['id']}",
        headers=auth_headers,
        json={"preset": "viewer"},
    )
    assert grant.status_code == 200, grant.text
    tokens = login(client, "delete-check@eauto.local", "FlowCheck@123")

    res = client.delete(f"/api/v1/admin/users/{user['id']}", headers=auth_headers)
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "deleted"

    # Account gone: cannot log in, no longer listed, grants removed.
    assert client.post("/api/v1/auth/login", json={"email": "delete-check@eauto.local", "password": "FlowCheck@123"}).status_code == 401
    users = client.get("/api/v1/admin/users", headers=auth_headers).json()
    assert all(u["id"] != user["id"] for u in users)
    grants = client.get("/api/v1/admin/projects/project-atmos/access", headers=auth_headers).json()
    assert all(g["user_id"] != user["id"] for g in grants)

    # Pre-delete session/refresh no longer works.
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401

    # Deletion was audited.
    audit = client.get("/api/v1/admin/audit-logs", headers=auth_headers).json()
    assert any(a["action"] == "user.deleted" for a in audit["items"])


def test_delete_requires_super_admin(client, auth_headers, demo_headers):
    user = _make_user(client, auth_headers, "delete-guard@eauto.local")
    denied = client.delete(f"/api/v1/admin/users/{user['id']}", headers=demo_headers)
    assert denied.status_code == 403
    # Target untouched.
    users = client.get("/api/v1/admin/users", headers=auth_headers).json()
    assert any(u["id"] == user["id"] for u in users)
