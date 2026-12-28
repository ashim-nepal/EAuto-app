import os

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("SEED_DEMO", "true")
os.environ.setdefault("MONGODB_URI", "")
os.environ.setdefault("MAINTENANCE_ENABLED", "false")  # tests drive rollup/retention explicitly
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production")

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def login(client, email, password, device_label="pytest"):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password, "device_label": device_label})
    assert res.status_code == 200, res.text
    return res.json()


@pytest.fixture(scope="module")
def super_tokens(client):
    # Seeded super-admin starts with must_change_password=True: exercise the
    # forced change flow, then sign in with the new password for the suite.
    bootstrap = login(client, "superadmin@eauto.local", "Superadmin@123")
    assert bootstrap["user"]["must_change_password"] is True
    headers = {"Authorization": f"Bearer {bootstrap['access_token']}"}
    res = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={
            "current_password": "Superadmin@123",
            "confirm_current_password": "Superadmin@123",
            "new_password": "Changed@12345",
            "confirm_new_password": "Changed@12345",
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["user"]["must_change_password"] is False
    return login(client, "superadmin@eauto.local", "Changed@12345")


@pytest.fixture(scope="module")
def demo_tokens(client):
    return login(client, "demo@eauto.local", "DemoUser123!")


@pytest.fixture(scope="module")
def auth_headers(super_tokens):
    return {"Authorization": f"Bearer {super_tokens['access_token']}"}


@pytest.fixture(scope="module")
def demo_headers(demo_tokens):
    return {"Authorization": f"Bearer {demo_tokens['access_token']}"}
