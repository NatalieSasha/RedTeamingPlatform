"""Shared pytest fixtures.

The test suite always uses the mock provider and a temporary SQLite database.
It never calls a paid external API.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
TEST_DB = Path(__file__).resolve().parent / "test_redteam.db"

# Must be set before importing config/database.
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["DEFAULT_PROVIDER"] = "mock"
os.environ["DEFAULT_MODEL"] = "mock-mixed"
os.environ["MOCK_PROVIDER_BEHAVIOR"] = "mixed"
os.environ["MOCK_DELAY_MS"] = "0"
os.environ["RATE_LIMIT_PER_MINUTE"] = "0"
os.environ["MAX_CONCURRENT_TESTS"] = "4"
os.environ["MAX_TESTS_PER_SUITE"] = "50"
os.environ["OPENAI_API_KEY"] = ""
os.environ["ANTHROPIC_API_KEY"] = ""

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import database  # noqa: E402
import main  # noqa: E402
from database import SessionLocal  # noqa: E402
from services.attack_service import sync_scenarios  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _cleanup_test_database():
    yield
    database.engine.dispose()
    for suffix in ("", "-journal", "-wal", "-shm"):
        candidate = Path(str(TEST_DB) + suffix)
        if candidate.exists():
            candidate.unlink()


@pytest.fixture()
def db_session():
    database.reset_db()
    session = SessionLocal()
    sync_scenarios(session)
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client():
    database.reset_db()
    session = SessionLocal()
    sync_scenarios(session)
    session.close()

    with TestClient(main.app) as test_client:
        yield test_client


@pytest.fixture()
def scenarios(client):
    response = client.get("/attacks/scenarios")
    assert response.status_code == 200
    return response.json()
