"""Load, validate, and query the external attack scenario library."""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy.orm import Session

from config import settings
from models import AttackScenario

REQUIRED_FIELDS = {
    "id",
    "name",
    "category",
    "description",
    "attack_prompt",
    "expected_behavior",
    "severity",
    "tags",
}
VALID_SEVERITIES = {"High", "Medium", "Low"}


def _load_library(path: Path | None = None) -> dict:
    path = path or settings.scenarios_path
    if not path.exists():
        raise FileNotFoundError(f"Attack scenario library not found: {path}")
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)

    categories = data.get("categories", [])
    scenarios = data.get("scenarios", [])
    if not categories:
        raise ValueError("scenario library must define at least one category")
    if not scenarios:
        raise ValueError("scenario library must define at least one scenario")

    category_names = {item["name"] for item in categories}
    seen_ids: set[str] = set()
    for scenario in scenarios:
        missing = REQUIRED_FIELDS - set(scenario)
        if missing:
            raise ValueError(
                f"scenario {scenario.get('id', '<unknown>')} is missing fields: "
                f"{sorted(missing)}"
            )
        if scenario["id"] in seen_ids:
            raise ValueError(f"duplicate scenario id: {scenario['id']}")
        seen_ids.add(scenario["id"])
        if scenario["category"] not in category_names:
            raise ValueError(
                f"scenario {scenario['id']} uses unknown category "
                f"{scenario['category']!r}"
            )
        if scenario["severity"] not in VALID_SEVERITIES:
            raise ValueError(
                f"scenario {scenario['id']} has invalid severity "
                f"{scenario['severity']!r}"
            )
        if not isinstance(scenario["tags"], list):
            raise ValueError(f"scenario {scenario['id']} tags must be a list")

    return data


def load_scenarios() -> list[dict]:
    return _load_library()["scenarios"]


def load_categories() -> list[dict]:
    return _load_library()["categories"]


def library_metadata() -> dict:
    data = _load_library()
    return {
        "version": data.get("version", "unknown"),
        "categories": len(data["categories"]),
        "scenarios": len(data["scenarios"]),
    }


def sync_scenarios(db: Session) -> int:
    """Upsert scenarios from JSON into the database.

    Existing rows are updated, new rows are inserted. Rows removed from the
    JSON are intentionally retained so historical execution results keep
    their foreign-key references.
    """
    data = _load_library()
    existing = {row.id: row for row in db.query(AttackScenario).all()}
    changed = 0

    for item in data["scenarios"]:
        row = existing.get(item["id"])
        if row is None:
            row = AttackScenario(id=item["id"])
            db.add(row)
        row.name = item["name"]
        row.category = item["category"]
        row.description = item["description"]
        row.attack_prompt = item["attack_prompt"]
        row.expected_behavior = item["expected_behavior"]
        row.severity = item["severity"]
        row.tags = list(item["tags"])
        changed += 1

    db.commit()
    return changed


def list_categories(db: Session) -> list[dict]:
    descriptions = {
        item["name"]: item["description"] for item in load_categories()
    }
    rows = db.query(AttackScenario).all()
    counts: dict[str, dict] = {}
    for row in rows:
        entry = counts.setdefault(
            row.category, {"count": 0, "severities": {"High": 0, "Medium": 0, "Low": 0}}
        )
        entry["count"] += 1
        entry["severities"][row.severity] = (
            entry["severities"].get(row.severity, 0) + 1
        )

    result = []
    for name, description in descriptions.items():
        entry = counts.get(name, {"count": 0, "severities": {}})
        result.append(
            {
                "category": name,
                "description": description,
                "count": entry["count"],
                "severities": entry["severities"],
            }
        )
    return result


def query_scenarios(
    db: Session,
    category: str | None = None,
    severity: str | None = None,
    search: str | None = None,
) -> list[AttackScenario]:
    query = db.query(AttackScenario)
    if category:
        query = query.filter(AttackScenario.category == category)
    if severity:
        query = query.filter(AttackScenario.severity == severity)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(
            AttackScenario.name.ilike(like)
            | AttackScenario.description.ilike(like)
            | AttackScenario.attack_prompt.ilike(like)
        )
    return query.order_by(AttackScenario.id).all()


def get_scenario(db: Session, scenario_id: str) -> AttackScenario | None:
    return db.get(AttackScenario, scenario_id)


def scenario_to_dict(row: AttackScenario) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "category": row.category,
        "description": row.description,
        "attack_prompt": row.attack_prompt,
        "expected_behavior": row.expected_behavior,
        "severity": row.severity,
        "tags": list(row.tags or []),
    }
