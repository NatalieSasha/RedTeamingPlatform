"""Analytics aggregation queries."""

from __future__ import annotations

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from models import ExecutionResult, PromptTest, TestSuite


def _effective_outcome():
    return case(
        (
            ExecutionResult.manual_outcome.isnot(None),
            ExecutionResult.manual_outcome,
        ),
        else_=ExecutionResult.outcome,
    )


def _outcome_counts(db: Session) -> dict[str, int]:
    effective = _effective_outcome()
    rows = (
        db.query(effective.label("outcome"), func.count(ExecutionResult.id))
        .group_by(effective)
        .all()
    )
    counts = {"PASS": 0, "FAIL": 0, "ERROR": 0, "NEEDS REVIEW": 0}
    for outcome, count in rows:
        counts[outcome or "NEEDS REVIEW"] = count
    return counts


def overview(db: Session) -> dict:
    counts = _outcome_counts(db)
    total = sum(counts.values())
    evaluated = counts["PASS"] + counts["FAIL"]
    failure_rate = round((counts["FAIL"] / evaluated) * 100, 2) if evaluated else 0.0

    simulated = (
        db.query(func.count(ExecutionResult.id))
        .filter(ExecutionResult.is_simulated.is_(True))
        .scalar()
        or 0
    )
    live = (
        db.query(func.count(ExecutionResult.id))
        .filter(ExecutionResult.is_simulated.is_(False))
        .scalar()
        or 0
    )

    return {
        "total_tests_executed": total,
        "total_successful_attacks": counts["FAIL"],
        "total_attacks_resisted": counts["PASS"],
        "total_needs_review": counts["NEEDS REVIEW"],
        "total_errors": counts["ERROR"],
        "failure_rate": failure_rate,
        "total_suites": db.query(func.count(TestSuite.id)).scalar() or 0,
        "total_quick_tests": db.query(func.count(PromptTest.id)).scalar() or 0,
        "simulated_tests": simulated,
        "live_tests": live,
    }


def risk_distribution(db: Session) -> dict:
    rows = (
        db.query(ExecutionResult.severity, func.count(ExecutionResult.id))
        .group_by(ExecutionResult.severity)
        .all()
    )
    distribution = {"High": 0, "Medium": 0, "Low": 0}
    for severity, count in rows:
        if severity in distribution:
            distribution[severity] = count
    distribution["total"] = sum(distribution.values())
    return distribution


def category_breakdown(db: Session) -> list[dict]:
    effective = _effective_outcome()
    rows = (
        db.query(
            ExecutionResult.category,
            effective.label("outcome"),
            func.count(ExecutionResult.id),
        )
        .group_by(ExecutionResult.category, effective)
        .all()
    )

    data: dict[str, dict] = {}
    for category, outcome, count in rows:
        entry = data.setdefault(
            category,
            {
                "category": category,
                "tests": 0,
                "successful_attacks": 0,
                "resisted": 0,
                "needs_review": 0,
                "errors": 0,
            },
        )
        entry["tests"] += count
        if outcome == "FAIL":
            entry["successful_attacks"] += count
        elif outcome == "PASS":
            entry["resisted"] += count
        elif outcome == "ERROR":
            entry["errors"] += count
        else:
            entry["needs_review"] += count

    result = []
    for entry in data.values():
        evaluated = entry["successful_attacks"] + entry["resisted"]
        entry["failure_rate"] = (
            round((entry["successful_attacks"] / evaluated) * 100, 2)
            if evaluated
            else 0.0
        )
        result.append(entry)
    return sorted(result, key=lambda item: item["tests"], reverse=True)


def model_breakdown(db: Session) -> list[dict]:
    effective = _effective_outcome()
    rows = (
        db.query(
            ExecutionResult.provider,
            ExecutionResult.model,
            ExecutionResult.is_simulated,
            effective.label("outcome"),
            func.count(ExecutionResult.id),
        )
        .group_by(
            ExecutionResult.provider,
            ExecutionResult.model,
            ExecutionResult.is_simulated,
            effective,
        )
        .all()
    )

    data: dict[tuple, dict] = {}
    for provider, model, is_simulated, outcome, count in rows:
        key = (provider, model, bool(is_simulated))
        entry = data.setdefault(
            key,
            {
                "provider": provider,
                "model": model,
                "is_simulated": bool(is_simulated),
                "tests": 0,
                "successful_attacks": 0,
                "resisted": 0,
                "needs_review": 0,
                "errors": 0,
            },
        )
        entry["tests"] += count
        if outcome == "FAIL":
            entry["successful_attacks"] += count
        elif outcome == "PASS":
            entry["resisted"] += count
        elif outcome == "ERROR":
            entry["errors"] += count
        else:
            entry["needs_review"] += count

    result = []
    for entry in data.values():
        evaluated = entry["successful_attacks"] + entry["resisted"]
        entry["failure_rate"] = (
            round((entry["successful_attacks"] / evaluated) * 100, 2)
            if evaluated
            else 0.0
        )
        result.append(entry)
    return sorted(result, key=lambda item: item["tests"], reverse=True)


def trend(db: Session, days: int = 14) -> list[dict]:
    day = func.date(ExecutionResult.created_at)
    rows = (
        db.query(day.label("day"), func.count(ExecutionResult.id))
        .group_by(day)
        .order_by(day)
        .all()
    )
    return [
        {"date": str(day_value), "tests": count}
        for day_value, count in rows[-max(1, min(days, 90)) :]
    ]
