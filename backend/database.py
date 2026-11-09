"""Database engine, session management, and additive SQLite migrations."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

from config import settings

SQLALCHEMY_DATABASE_URL = settings.database_url

connect_args = {}
if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):  # noqa: ANN001
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def get_db() -> Generator:
    """FastAPI dependency that always closes the session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Columns added to the original prompt_tests table. Existing rows keep NULLs.
_PROMPT_TEST_MIGRATIONS = {
    "created_at": "DATETIME",
    "outcome": "VARCHAR",
    "severity": "VARCHAR",
    "explanation": "TEXT",
    "execution_time_ms": "INTEGER",
    "provider": "VARCHAR",
    "model": "VARCHAR",
    "is_simulated": "BOOLEAN",
}


def _migrate_prompt_tests() -> None:
    """Add new columns to the legacy table without deleting existing rows."""
    inspector = inspect(engine)
    if "prompt_tests" not in inspector.get_table_names():
        return

    existing = {column["name"] for column in inspector.get_columns("prompt_tests")}
    with engine.begin() as connection:
        for column, column_type in _PROMPT_TEST_MIGRATIONS.items():
            if column not in existing:
                connection.execute(
                    text(
                        f"ALTER TABLE prompt_tests ADD COLUMN {column} {column_type}"
                    )
                )


def init_db() -> None:
    """Create missing tables and apply safe additive migrations."""
    # Import models so all tables are registered on Base.metadata.
    import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_prompt_tests()


def reset_db() -> None:
    """Drop and recreate all tables. Intended for tests only."""
    import models  # noqa: F401

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
