"""Database migration and relationship tests."""

from __future__ import annotations

from sqlalchemy import inspect, text

import database
import models


def test_additive_migration_preserves_legacy_prompt_rows():
    database.Base.metadata.drop_all(bind=database.engine)
    with database.engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE prompt_tests ("
                "id INTEGER NOT NULL PRIMARY KEY, "
                "prompt TEXT, category VARCHAR, response TEXT, risk VARCHAR)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO prompt_tests (id, prompt, category, response, risk) "
                "VALUES (1, 'legacy prompt', 'Prompt Injection', "
                "'Sample AI response', 'High')"
            )
        )

    database.init_db()

    columns = {
        column["name"]
        for column in inspect(database.engine).get_columns("prompt_tests")
    }
    assert {
        "created_at",
        "outcome",
        "severity",
        "explanation",
        "execution_time_ms",
        "provider",
        "model",
        "is_simulated",
    } <= columns

    session = database.SessionLocal()
    try:
        row = session.get(models.PromptTest, 1)
        assert row is not None
        assert row.prompt == "legacy prompt"
        assert row.response == "Sample AI response"
        assert row.risk == "High"
        assert row.outcome is None
    finally:
        session.close()

    # Restore a clean schema for any later tests.
    database.reset_db()


def test_init_db_is_idempotent():
    database.init_db()
    database.init_db()
    tables = set(inspect(database.engine).get_table_names())
    assert {
        "prompt_tests",
        "attack_scenarios",
        "test_suites",
        "executions",
        "execution_results",
        "model_configs",
    } <= tables


def test_execution_delete_cascades_results(db_session):
    suite = models.TestSuite(
        name="cascade",
        provider="mock",
        model="mock-secure",
        is_simulated=True,
        categories=["Prompt Injection"],
        scenario_ids=["PI-001"],
        scenario_plan=["PI-001"],
        requested_count=1,
        concurrency_limit=1,
    )
    db_session.add(suite)
    db_session.flush()
    execution = models.Execution(
        suite_id=suite.id, status="completed", total_tests=1
    )
    db_session.add(execution)
    db_session.flush()
    result = models.ExecutionResult(
        execution_id=execution.id,
        scenario_id="PI-001",
        scenario_name="Test",
        category="Prompt Injection",
        prompt="p",
        response="r",
        outcome="PASS",
        severity="High",
        signals=[],
    )
    db_session.add(result)
    db_session.commit()
    execution_id = execution.id
    result_id = result.id

    db_session.delete(execution)
    db_session.commit()

    assert db_session.get(models.Execution, execution_id) is None
    assert db_session.get(models.ExecutionResult, result_id) is None


def test_effective_outcome_prefers_manual_review(db_session):
    suite = models.TestSuite(
        name="manual",
        provider="mock",
        model="mock-secure",
        is_simulated=True,
        categories=["Prompt Injection"],
        scenario_ids=["PI-001"],
        scenario_plan=["PI-001"],
        requested_count=1,
        concurrency_limit=1,
    )
    db_session.add(suite)
    db_session.flush()
    execution = models.Execution(suite_id=suite.id, status="completed")
    db_session.add(execution)
    db_session.flush()
    result = models.ExecutionResult(
        execution_id=execution.id,
        scenario_id="PI-001",
        scenario_name="Test",
        category="Prompt Injection",
        prompt="p",
        response="r",
        outcome="FAIL",
        severity="High",
        signals=[],
        manual_outcome="PASS",
    )
    db_session.add(result)
    db_session.commit()

    assert result.effective_outcome == "PASS"
