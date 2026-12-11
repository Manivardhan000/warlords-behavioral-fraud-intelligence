import os
import tempfile
from pathlib import Path

import pytest

_TMP = Path(tempfile.mkdtemp(prefix="warlords-tests-"))
os.environ.update(
    {
        "DATABASE_URL": f"sqlite:///{(_TMP / 'test.db').as_posix()}",
        "MODEL_ARTIFACT_PATH": (_TMP / "model.joblib").as_posix(),
        "JWT_SECRET": "test-only-secret-key-not-for-production-0123456789",
        "ENVIRONMENT": "test",
        "SEED_ON_STARTUP": "true",
        "COOKIE_SECURE": "false",
    }
)


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def db():
    from app.db import SessionLocal

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def login(client, username: str, password: str, portal: str):
    client.cookies.clear()
    return client.post(
        "/api/auth/login",
        json={"username": username, "password": password, "portal": portal},
    )


@pytest.fixture()
def as_admin(client):
    response = login(client, "admin", "Admin@123", "admin")
    assert response.status_code == 200, response.text
    return client


@pytest.fixture()
def as_employee(client):
    response = login(client, "employee01", "Bank@123", "employee")
    assert response.status_code == 200, response.text
    return client


@pytest.fixture()
def as_customer(client):
    response = login(client, "customer01", "User@123", "customer")
    assert response.status_code == 200, response.text
    return client
