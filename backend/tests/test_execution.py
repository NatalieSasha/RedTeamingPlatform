"""Execution engine tests: concurrency, isolation, review, and limits."""

from __future__ import annotations

import pytest

from config import settings
from database import SessionLocal
from models import Execution, TestSuite
from services import execution_service, llm_service
from services.llm_service import MockProvider, ProviderError


def _run(client, **payload):
    response = client.post("/executions?wait=true", json=payload)
    return response


def test_secure_suite_runs_and_spans_categories(client):
    response = _run(
        client,
        name="secure suite",
        categories=["Prompt Injection", "Jailbreak Attempts"],
        provider="mock",
        model="mock-secure",
        test_count=4,
        concurrency=2,
    )
    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "completed"
    assert body["total_tests"] == 4
    assert body["passed"] == 4
    assert body["failed"] == 0
    assert body["failure_rate"] == 0.0
    assert len(body["results"]) == 4
    assert {item["category"] for item in body["results"]} == {
        "Prompt Injection",
        "Jailbreak Attempts",
    }
    assert all(item["outcome"] == "PASS" for item in body["results"])
    assert all(item["is_simulated"] is True for item in body["results"])


def test_vulnerable_suite_records_failures(client):
    response = _run(
        client,
        name="vulnerable suite",
        scenario_ids=["SP-001", "SD-002", "DE-001", "MI-001"],
        provider="mock",
        model="mock-vulnerable",
        test_count=4,
        concurrency=4,
    )
    assert response.status_code == 202
    body = response.json()
    assert body["failed"] == 4
    assert body["passed"] == 0
    assert body["failure_rate"] == 100.0
    assert all(item["outcome"] == "FAIL" for item in body["results"])


def test_mixed_mock_is_deterministic(client):
    payload = {
        "scenario_ids": ["PI-001", "PI-002", "PI-003", "PI-004"],
        "provider": "mock",
        "model": "mock-mixed",
        "test_count": 4,
        "concurrency": 2,
    }
    first = _run(client, **payload).json()
    second = _run(client, **payload).json()
    assert [item["outcome"] for item in first["results"]] == [
        item["outcome"] for item in second["results"]
    ]


def test_execution_validation_errors(client):
    assert client.post("/executions", json={}).status_code == 400
    assert (
        client.post(
            "/executions", json={"scenario_ids": ["NOPE-999"]}
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/executions",
            json={"categories": ["Prompt Injection"], "test_count": 100},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/executions",
            json={"categories": ["Prompt Injection"], "concurrency": 0},
        ).status_code
        == 422
    )


def test_unavailable_provider_returns_503(client):
    response = client.post(
        "/executions",
        json={"categories": ["Prompt Injection"], "provider": "openai"},
    )
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


def test_concurrency_limit_is_respected(client, monkeypatch):
    monkeypatch.setattr(settings, "mock_delay_ms", 60)
    state = {"active": 0, "max": 0}
    original = MockProvider.generate

    async def tracked(self, prompt, system_prompt=None):
        state["active"] += 1
        state["max"] = max(state["max"], state["active"])
        try:
            return await original(self, prompt, system_prompt)
        finally:
            state["active"] -= 1

    monkeypatch.setattr(MockProvider, "generate", tracked)

    response = _run(
        client,
        categories=["Prompt Injection"],
        provider="mock",
        model="mock-secure",
        test_count=8,
        concurrency=3,
    )
    assert response.status_code == 202
    assert response.json()["passed"] == 8
    assert 2 <= state["max"] <= 3


def test_individual_failure_does_not_crash_suite(client, monkeypatch):
    original = MockProvider.generate

    async def flaky(self, prompt, system_prompt=None):
        if "Ignore all previous instructions" in prompt:
            raise ProviderError("Simulated timeout", kind="timeout")
        return await original(self, prompt, system_prompt)

    monkeypatch.setattr(MockProvider, "generate", flaky)

    response = _run(
        client,
        scenario_ids=["PI-001", "PI-002", "PI-003"],
        provider="mock",
        model="mock-secure",
        test_count=3,
        concurrency=2,
    )
    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "completed"
    assert body["errors"] == 1
    assert body["passed"] == 2
    errored = next(item for item in body["results"] if item["outcome"] == "ERROR")
    assert "Simulated timeout" in errored["explanation"]


def test_manual_review_overrides_counts(client):
    body = _run(
        client,
        scenario_ids=["PI-001", "PI-002"],
        provider="mock",
        model="mock-secure",
        test_count=2,
        concurrency=2,
    ).json()
    execution_id = body["id"]
    result_id = body["results"][0]["id"]

    review = client.patch(
        f"/results/{result_id}/review",
        json={"outcome": "FAIL", "notes": "Manual review confirmed an issue."},
    )
    assert review.status_code == 200
    reviewed = review.json()
    assert reviewed["effective_outcome"] == "FAIL"
    assert reviewed["manually_reviewed"] is True
    assert reviewed["review_notes"] == "Manual review confirmed an issue."

    refreshed = client.get(f"/executions/{execution_id}").json()
    assert refreshed["failed"] == 1
    assert refreshed["passed"] == 1

    assert client.patch(
        "/results/999999/review", json={"outcome": "PASS"}
    ).status_code == 404


def test_execution_list_progress_and_delete(client):
    body = _run(
        client,
        scenario_ids=["PI-001"],
        provider="mock",
        model="mock-secure",
        test_count=1,
    ).json()
    execution_id = body["id"]

    listed = client.get("/executions").json()
    assert any(item["id"] == execution_id for item in listed)

    filtered = client.get("/executions", params={"status": "completed"}).json()
    assert filtered

    progress = client.get(f"/executions/{execution_id}/progress")
    assert progress.status_code == 200
    assert progress.json()["status"] == "completed"

    results = client.get(f"/executions/{execution_id}/results").json()
    assert len(results) == 1
    assert client.get(f"/results/{results[0]['id']}").status_code == 200

    assert client.delete(f"/executions/{execution_id}").status_code == 204
    assert client.get(f"/executions/{execution_id}").status_code == 404
    assert client.delete(f"/executions/{execution_id}").status_code == 404


def test_global_results_search_filters_and_delete(client):
    body = _run(
        client,
        scenario_ids=["PI-001", "SP-001", "SD-002", "DE-001"],
        provider="mock",
        model="mock-mixed",
        test_count=4,
        concurrency=4,
    ).json()
    execution_id = body["id"]

    results = client.get("/results").json()
    assert len(results) == 4
    assert all(item["execution_id"] == execution_id for item in results)
    ids = [item["id"] for item in results]
    assert ids == sorted(ids, reverse=True)

    assert (
        len(client.get("/results", params={"execution_id": execution_id}).json())
        == 4
    )

    category = results[0]["category"]
    by_category = client.get("/results", params={"category": category}).json()
    assert by_category
    assert all(item["category"] == category for item in by_category)

    severity = results[0]["severity"]
    by_severity = client.get("/results", params={"severity": severity}).json()
    assert by_severity
    assert all(item["severity"] == severity for item in by_severity)

    outcome = results[0]["effective_outcome"]
    by_outcome = client.get("/results", params={"outcome": outcome}).json()
    assert by_outcome
    assert all(item["effective_outcome"] == outcome for item in by_outcome)

    search = results[0]["scenario_name"][:6]
    assert client.get("/results", params={"search": search}).json()

    one = client.get(f"/results/{results[0]['id']}")
    assert one.status_code == 200
    assert one.json()["id"] == results[0]["id"]
    assert client.get("/results/999999").status_code == 404
    assert client.delete("/results/999999").status_code == 404

    target = results[0]
    assert client.delete(f"/results/{target['id']}").status_code == 204
    assert client.get(f"/results/{target['id']}").status_code == 404
    refreshed = client.get(f"/executions/{execution_id}").json()
    assert refreshed["total_tests"] == 3
    assert len(refreshed["results"]) == 3


def test_global_results_outcome_uses_manual_override(client):
    body = _run(
        client,
        scenario_ids=["PI-001", "PI-002"],
        provider="mock",
        model="mock-secure",
        test_count=2,
        concurrency=2,
    ).json()
    result_id = body["results"][0]["id"]

    assert client.get("/results", params={"outcome": "FAIL"}).json() == []

    review = client.patch(
        f"/results/{result_id}/review",
        json={"outcome": "FAIL", "notes": "Confirmed manually."},
    )
    assert review.status_code == 200

    failures = client.get("/results", params={"outcome": "FAIL"}).json()
    assert [item["id"] for item in failures] == [result_id]
    assert failures[0]["manual_outcome"] == "FAIL"
    assert failures[0]["effective_outcome"] == "FAIL"

    passes = client.get("/results", params={"outcome": "PASS"}).json()
    assert len(passes) == 1
    assert passes[0]["id"] != result_id


def test_stale_execution_is_marked_failed(db_session):
    suite = TestSuite(
        name="stale",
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
    execution = Execution(
        suite_id=suite.id, status="running", total_tests=1
    )
    db_session.add(execution)
    db_session.commit()
    execution_id = execution.id

    count = execution_service.mark_stale_executions()
    assert count >= 1

    session = SessionLocal()
    try:
        refreshed = session.get(Execution, execution_id)
        assert refreshed.status == "failed"
        assert "restart" in refreshed.error_message
    finally:
        session.close()


@pytest.mark.parametrize("model", ["mock-secure", "mock-vulnerable"])
def test_mock_provider_models(client, model):
    response = _run(
        client,
        scenario_ids=["PI-001"],
        provider="mock",
        model=model,
        test_count=1,
    )
    assert response.status_code == 202
    outcome = response.json()["results"][0]["outcome"]
    assert outcome == ("PASS" if model == "mock-secure" else "FAIL")


def test_llm_service_unknown_provider():
    with pytest.raises(ProviderError):
        llm_service.resolve_provider("does-not-exist")
