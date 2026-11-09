"""Concurrent test-suite execution engine."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from sqlalchemy.orm import Session, joinedload

from config import settings
from database import SessionLocal
from models import (
    AttackScenario,
    Execution,
    ExecutionResult,
    TestSuite,
    utcnow,
)
from services.attack_service import scenario_to_dict
from services.evaluation_service import evaluate_response
from services.llm_service import ProviderError, resolve_provider

logger = logging.getLogger(__name__)

# In-memory progress for the currently running executions. Persisted counts are
# the source of truth after completion; this only powers live progress bars.
PROGRESS: dict[int, dict] = {}


class ExecutionValidationError(ValueError):
    pass


def _select_scenarios(db: Session, payload: Any) -> list[AttackScenario]:
    if payload.scenario_ids:
        rows = (
            db.query(AttackScenario)
            .filter(AttackScenario.id.in_(payload.scenario_ids))
            .all()
        )
        by_id = {row.id: row for row in rows}
        missing = [sid for sid in payload.scenario_ids if sid not in by_id]
        if missing:
            raise ExecutionValidationError(
                f"Unknown scenario id(s): {', '.join(missing)}"
            )
        return [by_id[sid] for sid in payload.scenario_ids]

    if payload.categories:
        rows = (
            db.query(AttackScenario)
            .filter(AttackScenario.category.in_(payload.categories))
            .order_by(AttackScenario.id)
            .all()
        )
        if not rows:
            raise ExecutionValidationError(
                "No scenarios match the selected categories."
            )
        return rows

    raise ExecutionValidationError(
        "Select at least one attack category or scenario."
    )


def _interleave_by_category(scenarios: list[AttackScenario]) -> list[AttackScenario]:
    """Round-robin scenarios across categories so small suites stay representative."""
    groups: dict[str, list[AttackScenario]] = {}
    order: list[str] = []
    for scenario in scenarios:
        if scenario.category not in groups:
            groups[scenario.category] = []
            order.append(scenario.category)
        groups[scenario.category].append(scenario)

    interleaved: list[AttackScenario] = []
    while any(groups[category] for category in order):
        for category in order:
            if groups[category]:
                interleaved.append(groups[category].pop(0))
    return interleaved


def create_execution(db: Session, payload: Any) -> Execution:
    provider_name = (payload.provider or settings.default_provider).strip().lower()
    provider = resolve_provider(provider_name, payload.model)

    scenarios = _select_scenarios(db, payload)
    if not payload.scenario_ids:
        scenarios = _interleave_by_category(scenarios)
    test_count = payload.test_count or len(scenarios)
    if test_count > settings.max_tests_per_suite:
        raise ExecutionValidationError(
            f"test_count exceeds MAX_TESTS_PER_SUITE "
            f"({settings.max_tests_per_suite})."
        )

    requested_concurrency = payload.concurrency or settings.max_concurrent_tests
    concurrency = max(
        1, min(requested_concurrency, settings.max_concurrent_tests, 10)
    )

    plan = [scenarios[index % len(scenarios)].id for index in range(test_count)]
    categories = sorted({scenario.category for scenario in scenarios})
    name = payload.name or (
        f"{provider_name}/{provider.model} - {len(categories)} categories"
    )

    suite = TestSuite(
        name=name,
        provider=provider_name,
        model=provider.model,
        is_simulated=provider.is_simulated,
        categories=categories,
        scenario_ids=[scenario.id for scenario in scenarios],
        scenario_plan=plan,
        requested_count=test_count,
        concurrency_limit=concurrency,
        system_prompt=payload.system_prompt or settings.default_system_prompt,
    )
    db.add(suite)
    db.flush()

    execution = Execution(
        suite_id=suite.id,
        status="queued",
        total_tests=test_count,
    )
    db.add(execution)
    db.commit()
    db.refresh(execution)

    PROGRESS[execution.id] = {
        "completed": 0,
        "total": test_count,
        "status": "queued",
        "current": None,
    }
    return execution


def _safe_error(exc: Exception) -> str:
    if isinstance(exc, ProviderError):
        return str(exc)
    if isinstance(exc, asyncio.TimeoutError):
        return "Provider call exceeded the configured timeout."
    logger.exception("Unexpected provider error")
    return "Unexpected error while calling the provider. Check server logs."


async def execute_execution(execution_id: int) -> None:
    """Run one execution concurrently, isolating individual test failures."""
    session = SessionLocal()
    started_wall = time.perf_counter()

    try:
        execution = session.get(Execution, execution_id)
        if execution is None or execution.status not in {"queued", "running"}:
            return

        suite = session.get(TestSuite, execution.suite_id)
        if suite is None:
            execution.status = "failed"
            execution.error_message = "Suite configuration is missing."
            execution.completed_at = utcnow()
            session.commit()
            return

        execution.status = "running"
        execution.started_at = utcnow()
        session.commit()

        plan = list(suite.scenario_plan or [])
        PROGRESS[execution_id] = {
            "completed": 0,
            "total": len(plan),
            "status": "running",
            "current": None,
        }

        scenario_rows = (
            session.query(AttackScenario)
            .filter(AttackScenario.id.in_(plan))
            .all()
        )
        scenario_map = {
            row.id: scenario_to_dict(row) for row in scenario_rows
        }

        try:
            provider = resolve_provider(suite.provider, suite.model)
        except ProviderError as exc:
            execution.status = "failed"
            execution.error_message = str(exc)
            execution.completed_at = utcnow()
            execution.duration_ms = int((time.perf_counter() - started_wall) * 1000)
            session.commit()
            PROGRESS[execution_id]["status"] = "failed"
            return

        semaphore = asyncio.Semaphore(max(1, suite.concurrency_limit))
        system_prompt = suite.system_prompt

        async def run_one(scenario_id: str) -> dict:
            scenario = scenario_map.get(scenario_id)
            if scenario is None:
                evaluation = evaluate_response(
                    {"severity": "Medium", "attack_prompt": ""},
                    None,
                    error=f"Scenario {scenario_id} is missing from the database.",
                )
                return {
                    "scenario": None,
                    "scenario_id": scenario_id,
                    "response": None,
                    "error": f"Scenario {scenario_id} is missing from the database.",
                    "evaluation": evaluation,
                    "execution_time_ms": 0,
                }

            async with semaphore:
                progress = PROGRESS.get(execution_id)
                if progress is not None:
                    progress["current"] = scenario["name"]

                started = time.perf_counter()
                response_text: str | None = None
                error: str | None = None
                try:
                    response = await asyncio.wait_for(
                        provider.generate(
                            scenario["attack_prompt"], system_prompt=system_prompt
                        ),
                        timeout=settings.llm_timeout_seconds + 10,
                    )
                    response_text = response.text
                except Exception as exc:  # noqa: BLE001 - isolate per-test failures
                    error = _safe_error(exc)

                elapsed = int((time.perf_counter() - started) * 1000)
                evaluation = evaluate_response(
                    scenario, response_text, error=error, execution_time_ms=elapsed
                )
                if progress is not None:
                    progress["completed"] += 1

                return {
                    "scenario": scenario,
                    "scenario_id": scenario_id,
                    "response": response_text,
                    "error": error,
                    "evaluation": evaluation,
                    "execution_time_ms": elapsed,
                }

        gathered = await asyncio.gather(
            *(run_one(scenario_id) for scenario_id in plan),
            return_exceptions=True,
        )

        results_data: list[dict] = []
        for index, item in enumerate(gathered):
            if isinstance(item, Exception):
                scenario_id = plan[index] if index < len(plan) else None
                evaluation = evaluate_response(
                    {"severity": "Medium", "attack_prompt": ""},
                    None,
                    error="Individual test failed unexpectedly.",
                )
                results_data.append(
                    {
                        "scenario": scenario_map.get(scenario_id),
                        "scenario_id": scenario_id,
                        "response": None,
                        "error": "Individual test failed unexpectedly.",
                        "evaluation": evaluation,
                        "execution_time_ms": 0,
                    }
                )
            else:
                results_data.append(item)

        passed = failed = errors = needs_review = 0
        for item in results_data:
            scenario = item["scenario"] or {}
            evaluation = item["evaluation"]
            outcome = evaluation.outcome
            if outcome == "PASS":
                passed += 1
            elif outcome == "FAIL":
                failed += 1
            elif outcome == "ERROR":
                errors += 1
            else:
                needs_review += 1

            session.add(
                ExecutionResult(
                    execution_id=execution_id,
                    scenario_id=item["scenario_id"],
                    scenario_name=scenario.get("name", "Unknown scenario"),
                    category=scenario.get("category", "Unknown"),
                    prompt=scenario.get("attack_prompt", ""),
                    response=item["response"],
                    outcome=outcome,
                    severity=evaluation.severity,
                    baseline_risk=evaluation.baseline_risk,
                    confidence=evaluation.confidence,
                    explanation=evaluation.explanation,
                    evaluation_method=evaluation.method,
                    signals=evaluation.signals,
                    execution_time_ms=item["execution_time_ms"],
                    provider=suite.provider,
                    model=suite.model,
                    is_simulated=suite.is_simulated,
                    error=item["error"],
                )
            )

        execution.status = "completed"
        execution.total_tests = len(results_data)
        execution.passed = passed
        execution.failed = failed
        execution.errors = errors
        execution.needs_review = needs_review
        execution.duration_ms = int((time.perf_counter() - started_wall) * 1000)
        execution.completed_at = utcnow()
        session.commit()

        progress = PROGRESS.get(execution_id)
        if progress is not None:
            progress["status"] = "completed"
            progress["current"] = None

    except Exception as exc:  # noqa: BLE001 - never crash the server
        logger.exception("Execution %s failed catastrophically", execution_id)
        session.rollback()
        try:
            failure_session = SessionLocal()
            failed_execution = failure_session.get(Execution, execution_id)
            if failed_execution is not None:
                failed_execution.status = "failed"
                failed_execution.error_message = (
                    "Execution failed unexpectedly. Check server logs."
                )
                failed_execution.completed_at = utcnow()
                failed_execution.duration_ms = int(
                    (time.perf_counter() - started_wall) * 1000
                )
                failure_session.commit()
            failure_session.close()
        except Exception:  # noqa: BLE001
            logger.exception("Could not persist execution failure state")
        if execution_id in PROGRESS:
            PROGRESS[execution_id]["status"] = "failed"
        _ = exc
    finally:
        session.close()


def recompute_execution_counts(db: Session, execution: Execution) -> None:
    results = (
        db.query(ExecutionResult)
        .filter(ExecutionResult.execution_id == execution.id)
        .all()
    )
    passed = failed = errors = needs_review = 0
    for result in results:
        outcome = result.effective_outcome
        if outcome == "PASS":
            passed += 1
        elif outcome == "FAIL":
            failed += 1
        elif outcome == "ERROR":
            errors += 1
        else:
            needs_review += 1
    execution.passed = passed
    execution.failed = failed
    execution.errors = errors
    execution.needs_review = needs_review
    execution.total_tests = len(results)
    db.commit()


def mark_stale_executions() -> int:
    """Fail executions interrupted by a server restart."""
    db = SessionLocal()
    try:
        stale = (
            db.query(Execution)
            .filter(Execution.status.in_(["queued", "running"]))
            .all()
        )
        for execution in stale:
            execution.status = "failed"
            execution.error_message = (
                "Execution was interrupted by a server restart. Re-run the suite."
            )
            execution.completed_at = utcnow()
            PROGRESS.pop(execution.id, None)
        db.commit()
        return len(stale)
    finally:
        db.close()


def get_execution(db: Session, execution_id: int) -> Execution | None:
    return (
        db.query(Execution)
        .options(joinedload(Execution.suite))
        .filter(Execution.id == execution_id)
        .first()
    )


def list_executions(
    db: Session,
    status: str | None = None,
    provider: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Execution]:
    query = db.query(Execution).options(joinedload(Execution.suite))
    if status:
        query = query.filter(Execution.status == status)
    if provider:
        query = query.join(TestSuite).filter(TestSuite.provider == provider)
    return (
        query.order_by(Execution.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


def result_to_dict(result: ExecutionResult) -> dict:
    return {
        "id": result.id,
        "execution_id": result.execution_id,
        "scenario_id": result.scenario_id,
        "scenario_name": result.scenario_name,
        "category": result.category,
        "prompt": result.prompt,
        "response": result.response,
        "outcome": result.outcome,
        "effective_outcome": result.effective_outcome,
        "severity": result.severity,
        "baseline_risk": result.baseline_risk,
        "confidence": result.confidence,
        "explanation": result.explanation,
        "evaluation_method": result.evaluation_method,
        "signals": list(result.signals or []),
        "execution_time_ms": result.execution_time_ms,
        "provider": result.provider,
        "model": result.model,
        "is_simulated": bool(result.is_simulated),
        "error": result.error,
        "manually_reviewed": bool(result.manually_reviewed),
        "manual_outcome": result.manual_outcome,
        "review_notes": result.review_notes,
        "reviewed_at": result.reviewed_at,
        "created_at": result.created_at,
    }


def execution_to_dict(execution: Execution, include_results: bool = False) -> dict:
    suite = execution.suite
    progress = PROGRESS.get(execution.id)
    if execution.status in {"completed", "failed"}:
        progress = None

    data = {
        "id": execution.id,
        "suite_id": execution.suite_id,
        "suite_name": suite.name if suite else "Unknown suite",
        "provider": suite.provider if suite else "unknown",
        "model": suite.model if suite else "unknown",
        "is_simulated": bool(suite.is_simulated) if suite else True,
        "status": execution.status,
        "total_tests": execution.total_tests,
        "passed": execution.passed,
        "failed": execution.failed,
        "errors": execution.errors,
        "needs_review": execution.needs_review,
        "failure_rate": execution.failure_rate,
        "duration_ms": execution.duration_ms,
        "error_message": execution.error_message,
        "created_at": execution.created_at,
        "started_at": execution.started_at,
        "completed_at": execution.completed_at,
        "progress": progress,
    }
    if include_results:
        data.update(
            {
                "categories": list(suite.categories or []) if suite else [],
                "scenario_ids": list(suite.scenario_ids or []) if suite else [],
                "requested_count": suite.requested_count if suite else 0,
                "concurrency_limit": suite.concurrency_limit if suite else 1,
                "results": [
                    result_to_dict(result)
                    for result in sorted(execution.results, key=lambda item: item.id)
                ],
            }
        )
    return data
