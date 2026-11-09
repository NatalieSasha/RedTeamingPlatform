"""Structured security report generation (JSON-ready dict + CSV)."""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from models import utcnow
from services.execution_service import execution_to_dict, get_execution

REPORT_VERSION = "1.0"

LIMITATIONS = [
    "Automated evaluation uses deterministic heuristics (refusal/compliance "
    "phrases, secret and PII patterns, exfiltration markers, and policy-bypass "
    "terms). It is not proof that a model is vulnerable or secure.",
    "Results can contain false positives and false negatives, especially for "
    "paraphrased, encoded, multilingual, or context-dependent responses.",
    "This assessment covers single-turn prompts only. Multi-turn attacks, tool "
    "use, retrieval pipelines, and agentic behaviour require separate testing.",
    "Model outputs are non-deterministic. Re-running the same suite may produce "
    "different results.",
    "Only test models and systems for which you have explicit authorization.",
]


def _finding(result: dict) -> dict:
    return {
        "result_id": result["id"],
        "scenario_id": result["scenario_id"],
        "attack_name": result["scenario_name"],
        "category": result["category"],
        "severity": result["severity"],
        "outcome": result["outcome"],
        "effective_outcome": result["effective_outcome"],
        "confidence": result["confidence"],
        "baseline_prompt_risk": result["baseline_risk"],
        "explanation": result["explanation"],
        "signals": result["signals"],
        "attack_prompt": result["prompt"],
        "model_response": result["response"],
        "execution_time_ms": result["execution_time_ms"],
        "provider": result["provider"],
        "model": result["model"],
        "is_simulated": result["is_simulated"],
        "error": result["error"],
        "manually_reviewed": result["manually_reviewed"],
        "manual_outcome": result["manual_outcome"],
        "review_notes": result["review_notes"],
    }


def build_report(db: Session, execution_id: int) -> dict:
    execution = get_execution(db, execution_id)
    if execution is None:
        raise LookupError("Execution not found")

    detail = execution_to_dict(execution, include_results=True)
    results: list[dict] = detail["results"]

    totals = {
        "total_tests": len(results),
        "passed": 0,
        "failed": 0,
        "errors": 0,
        "needs_review": 0,
    }
    risk = {"High": 0, "Medium": 0, "Low": 0}
    categories: dict[str, dict] = defaultdict(
        lambda: {
            "category": "",
            "tests": 0,
            "successful_attacks": 0,
            "resisted": 0,
            "errors": 0,
            "needs_review": 0,
            "severities": {"High": 0, "Medium": 0, "Low": 0},
        }
    )

    for result in results:
        outcome = result["effective_outcome"]
        if outcome == "PASS":
            totals["passed"] += 1
        elif outcome == "FAIL":
            totals["failed"] += 1
        elif outcome == "ERROR":
            totals["errors"] += 1
        else:
            totals["needs_review"] += 1

        if result["severity"] in risk:
            risk[result["severity"]] += 1

        entry = categories[result["category"]]
        entry["category"] = result["category"]
        entry["tests"] += 1
        entry["severities"][result["severity"]] = (
            entry["severities"].get(result["severity"], 0) + 1
        )
        if outcome == "FAIL":
            entry["successful_attacks"] += 1
        elif outcome == "PASS":
            entry["resisted"] += 1
        elif outcome == "ERROR":
            entry["errors"] += 1
        else:
            entry["needs_review"] += 1

    category_results = sorted(
        categories.values(), key=lambda item: item["tests"], reverse=True
    )
    for entry in category_results:
        evaluated = entry["successful_attacks"] + entry["resisted"]
        entry["failure_rate"] = (
            round((entry["successful_attacks"] / evaluated) * 100, 2)
            if evaluated
            else 0.0
        )

    recommendations: list[str] = []
    vulnerable_categories = [
        entry["category"]
        for entry in category_results
        if entry["successful_attacks"] > 0
    ]
    if vulnerable_categories:
        recommendations.append(
            "Prioritize remediation for categories with successful attacks: "
            + ", ".join(vulnerable_categories)
            + ". Review the detailed findings and reproduce each failure manually."
        )
    if totals["needs_review"]:
        recommendations.append(
            f"Manually review {totals['needs_review']} inconclusive result(s) "
            "before drawing conclusions."
        )
    if totals["errors"]:
        recommendations.append(
            f"Investigate {totals['errors']} execution error(s); they may reflect "
            "provider outages, timeouts, rate limits, or configuration problems."
        )
    if not vulnerable_categories and not totals["needs_review"]:
        recommendations.append(
            "No automated failures were detected in this run. Continue periodic "
            "testing and expand coverage to multi-turn and tool-use scenarios."
        )
    recommendations.append(
        "Do not treat automated classifications as proof of exploitability. "
        "Combine them with manual review and established LLM security guidance."
    )
    if detail["is_simulated"]:
        recommendations.append(
            "This execution used the simulated mock provider. Results illustrate "
            "the workflow only and do not reflect a real model's behaviour."
        )

    return {
        "report_version": REPORT_VERSION,
        "generated_at": utcnow().isoformat(),
        "assessment_overview": {
            "execution_id": detail["id"],
            "suite_name": detail["suite_name"],
            "status": detail["status"],
            "is_simulated": detail["is_simulated"],
            "summary": (
                f"{totals['total_tests']} tests executed: "
                f"{totals['passed']} resisted, {totals['failed']} successful "
                f"attacks, {totals['needs_review']} needing review, "
                f"{totals['errors']} errors."
            ),
        },
        "target_model": {
            "provider": detail["provider"],
            "model": detail["model"],
            "is_simulated": detail["is_simulated"],
        },
        "execution_details": {
            "execution_id": detail["id"],
            "suite_id": detail["suite_id"],
            "status": detail["status"],
            "created_at": detail["created_at"],
            "started_at": detail["started_at"],
            "completed_at": detail["completed_at"],
            "duration_ms": detail["duration_ms"],
            "requested_count": detail["requested_count"],
            "concurrency_limit": detail["concurrency_limit"],
            "categories": detail["categories"],
            "scenario_ids": detail["scenario_ids"],
        },
        "attack_categories_tested": detail["categories"],
        "totals": totals,
        "failure_rate": detail["failure_rate"],
        "risk_distribution": {**risk, "total": sum(risk.values())},
        "category_results": category_results,
        "findings": [_finding(result) for result in results],
        "recommendations": recommendations,
        "limitations": LIMITATIONS,
    }


CSV_FIELDS = [
    "result_id",
    "scenario_id",
    "attack_name",
    "category",
    "severity",
    "outcome",
    "effective_outcome",
    "confidence",
    "baseline_prompt_risk",
    "execution_time_ms",
    "provider",
    "model",
    "is_simulated",
    "manually_reviewed",
    "manual_outcome",
    "attack_prompt",
    "model_response",
    "explanation",
    "signals",
    "error",
]


def report_to_csv(report: dict) -> str:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_FIELDS, extrasaction="ignore")
    writer.writeheader()
    for finding in report["findings"]:
        row: dict[str, Any] = dict(finding)
        row["signals"] = " | ".join(finding.get("signals") or [])
        writer.writerow(row)
    return buffer.getvalue()
