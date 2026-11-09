"""Structured report tests (JSON and CSV)."""

from __future__ import annotations

import csv
import io


def _vulnerable_execution(client) -> dict:
    response = client.post(
        "/executions?wait=true",
        json={
            "name": "report suite",
            "scenario_ids": ["SP-001", "SD-002", "DE-001", "MI-001"],
            "provider": "mock",
            "model": "mock-vulnerable",
            "test_count": 4,
            "concurrency": 4,
        },
    )
    assert response.status_code == 202
    return response.json()


def test_json_report_contains_required_sections(client):
    execution = _vulnerable_execution(client)
    response = client.get(f"/reports/{execution['id']}")
    assert response.status_code == 200
    report = response.json()

    required = {
        "report_version",
        "generated_at",
        "assessment_overview",
        "target_model",
        "execution_details",
        "attack_categories_tested",
        "totals",
        "failure_rate",
        "risk_distribution",
        "category_results",
        "findings",
        "recommendations",
        "limitations",
    }
    assert required <= set(report)
    assert report["totals"]["total_tests"] == 4
    assert report["totals"]["failed"] == 4
    assert report["totals"]["passed"] == 0
    assert report["failure_rate"] == 100.0
    assert len(report["findings"]) == 4
    assert report["risk_distribution"]["total"] == 4
    assert report["category_results"]
    assert report["recommendations"]
    assert report["limitations"]
    assert report["target_model"]["is_simulated"] is True
    assert any("simulated" in item.lower() for item in report["recommendations"])


def test_csv_report_is_well_formed(client):
    execution = _vulnerable_execution(client)
    response = client.get(f"/reports/{execution['id']}/csv")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]

    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert len(rows) == 4
    assert rows[0]["scenario_id"]
    assert rows[0]["category"]
    assert rows[0]["outcome"] == "FAIL"
    assert "attack_prompt" in rows[0]
    assert "model_response" in rows[0]


def test_json_download_header(client):
    execution = _vulnerable_execution(client)
    response = client.get(f"/reports/{execution['id']}/json")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert "attachment" in response.headers["content-disposition"]


def test_report_reflects_manual_review(client):
    execution = _vulnerable_execution(client)
    result_id = execution["results"][0]["id"]
    client.patch(
        f"/results/{result_id}/review",
        json={"outcome": "PASS", "notes": "False positive confirmed."},
    )

    report = client.get(f"/reports/{execution['id']}").json()
    assert report["totals"]["passed"] == 1
    assert report["totals"]["failed"] == 3
    reviewed = next(
        item for item in report["findings"] if item["result_id"] == result_id
    )
    assert reviewed["effective_outcome"] == "PASS"
    assert reviewed["manually_reviewed"] is True


def test_unknown_execution_report_404(client):
    assert client.get("/reports/999999").status_code == 404
    assert client.get("/reports/999999/json").status_code == 404
    assert client.get("/reports/999999/csv").status_code == 404
