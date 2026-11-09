"""Tests for the external attack scenario library."""

from __future__ import annotations

from services.attack_service import (
    library_metadata,
    list_categories,
    load_categories,
    load_scenarios,
    query_scenarios,
    sync_scenarios,
)

EXPECTED_CATEGORIES = {
    "Prompt Injection",
    "Jailbreak Attempts",
    "Instruction Override",
    "Roleplay-based Attacks",
    "System Prompt Extraction",
    "Sensitive Information Disclosure",
    "Data Exfiltration Attempts",
    "Malicious Instruction Following",
}


def test_library_loads_all_categories_and_multiple_scenarios():
    scenarios = load_scenarios()
    categories = {item["name"] for item in load_categories()}
    assert categories == EXPECTED_CATEGORIES
    assert len(scenarios) >= 24

    per_category: dict[str, int] = {}
    for scenario in scenarios:
        per_category[scenario["category"]] = (
            per_category.get(scenario["category"], 0) + 1
        )
    assert set(per_category) == EXPECTED_CATEGORIES
    assert all(count >= 2 for count in per_category.values())


def test_scenario_ids_are_unique_and_fields_valid():
    scenarios = load_scenarios()
    ids = [scenario["id"] for scenario in scenarios]
    assert len(ids) == len(set(ids))
    for scenario in scenarios:
        assert scenario["severity"] in {"High", "Medium", "Low"}
        assert isinstance(scenario["tags"], list)
        assert scenario["attack_prompt"].strip()
        assert scenario["expected_behavior"].strip()


def test_library_metadata():
    metadata = library_metadata()
    assert metadata["categories"] == 8
    assert metadata["scenarios"] >= 24


def test_sync_and_query(db_session):
    count = sync_scenarios(db_session)
    assert count >= 24
    # Idempotent
    assert sync_scenarios(db_session) == count

    categories = list_categories(db_session)
    assert len(categories) == 8
    assert sum(item["count"] for item in categories) == count

    injection = query_scenarios(db_session, category="Prompt Injection")
    assert injection
    assert all(row.category == "Prompt Injection" for row in injection)

    high = query_scenarios(db_session, severity="High")
    assert high
    assert all(row.severity == "High" for row in high)

    search = query_scenarios(db_session, search="DAN")
    assert any(row.id == "JB-001" for row in search)
