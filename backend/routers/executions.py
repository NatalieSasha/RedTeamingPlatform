"""Test-suite execution and result-review endpoints."""

from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from database import get_db
from models import Execution, ExecutionResult, utcnow
from schemas import (
    ExecutionCreate,
    ExecutionDetail,
    ExecutionOut,
    ExecutionResultOut,
    ReviewUpdate,
)
from services import execution_service
from services.llm_service import ProviderError
from services.rate_limit import llm_rate_limit

router = APIRouter(tags=["executions"])


@router.post(
    "/executions",
    response_model=ExecutionDetail,
    status_code=202,
    dependencies=[Depends(llm_rate_limit)],
    summary="Start a concurrent attack suite",
)
async def start_execution(
    payload: ExecutionCreate,
    background_tasks: BackgroundTasks,
    wait: bool = Query(
        default=False,
        description="Wait for completion before responding (useful for scripts/tests).",
    ),
    db: Session = Depends(get_db),
) -> dict:
    try:
        execution = execution_service.create_execution(db, payload)
    except ProviderError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except execution_service.ExecutionValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if wait:
        await execution_service.execute_execution(execution.id)
        db.expire_all()
        refreshed = execution_service.get_execution(db, execution.id)
        if refreshed is None:
            raise HTTPException(status_code=500, detail="Execution disappeared")
        return execution_service.execution_to_dict(refreshed, include_results=True)

    background_tasks.add_task(
        execution_service.execute_execution, execution.id
    )
    return execution_service.execution_to_dict(execution)


@router.get(
    "/executions",
    response_model=list[ExecutionOut],
    summary="List executions",
)
def list_executions(
    status: str | None = Query(
        default=None, pattern="^(queued|running|completed|failed)$"
    ),
    provider: str | None = Query(default=None, max_length=50),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = execution_service.list_executions(
        db, status=status, provider=provider, limit=limit, offset=offset
    )
    return [execution_service.execution_to_dict(row) for row in rows]


@router.get(
    "/executions/{execution_id}",
    response_model=ExecutionDetail,
    summary="Get execution details and results",
)
def get_execution(execution_id: int, db: Session = Depends(get_db)) -> dict:
    execution = execution_service.get_execution(db, execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")
    return execution_service.execution_to_dict(execution, include_results=True)


@router.get(
    "/executions/{execution_id}/results",
    response_model=list[ExecutionResultOut],
    summary="List results for an execution",
)
def get_execution_results(
    execution_id: int,
    outcome: str | None = Query(
        default=None, pattern="^(PASS|FAIL|ERROR|NEEDS REVIEW)$"
    ),
    category: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
) -> list[dict]:
    execution = execution_service.get_execution(db, execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")

    query = db.query(ExecutionResult).filter(
        ExecutionResult.execution_id == execution_id
    )
    if outcome:
        query = query.filter(
            (
                (ExecutionResult.manual_outcome == outcome)
                | (
                    ExecutionResult.manual_outcome.is_(None)
                    & (ExecutionResult.outcome == outcome)
                )
            )
        )
    if category:
        query = query.filter(ExecutionResult.category == category)

    rows = query.order_by(ExecutionResult.id).all()
    return [execution_service.result_to_dict(row) for row in rows]


@router.get(
    "/executions/{execution_id}/progress",
    summary="Live execution progress",
)
def get_progress(execution_id: int, db: Session = Depends(get_db)) -> dict:
    execution = execution_service.get_execution(db, execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")
    progress = execution_service.PROGRESS.get(execution_id)
    return {
        "execution_id": execution_id,
        "status": execution.status,
        "total_tests": execution.total_tests,
        "progress": progress,
    }


@router.delete(
    "/executions/{execution_id}",
    status_code=204,
    summary="Delete an execution and its results",
)
def delete_execution(execution_id: int, db: Session = Depends(get_db)) -> None:
    execution = db.get(Execution, execution_id)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")
    db.delete(execution)
    db.commit()


@router.get(
    "/results",
    response_model=list[ExecutionResultOut],
    summary="Search and filter all execution results",
)
def list_all_results(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=100),
    severity: str | None = Query(default=None, pattern="^(High|Medium|Low)$"),
    outcome: str | None = Query(
        default=None, pattern="^(PASS|FAIL|ERROR|NEEDS REVIEW)$"
    ),
    execution_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[dict]:
    query = db.query(ExecutionResult)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(
            ExecutionResult.prompt.ilike(like)
            | ExecutionResult.response.ilike(like)
            | ExecutionResult.scenario_name.ilike(like)
        )
    if category:
        query = query.filter(ExecutionResult.category == category)
    if severity:
        query = query.filter(ExecutionResult.severity == severity)
    if execution_id:
        query = query.filter(ExecutionResult.execution_id == execution_id)
    if outcome:
        query = query.filter(
            (ExecutionResult.manual_outcome == outcome)
            | (
                ExecutionResult.manual_outcome.is_(None)
                & (ExecutionResult.outcome == outcome)
            )
        )

    rows = (
        query.order_by(ExecutionResult.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [execution_service.result_to_dict(row) for row in rows]


@router.get(
    "/results/{result_id}",
    response_model=ExecutionResultOut,
    summary="Get one execution result",
)
def get_result(result_id: int, db: Session = Depends(get_db)) -> dict:
    row = db.get(ExecutionResult, result_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Result not found")
    return execution_service.result_to_dict(row)


@router.delete(
    "/results/{result_id}",
    status_code=204,
    summary="Delete one execution result",
)
def delete_result(result_id: int, db: Session = Depends(get_db)) -> None:
    row = db.get(ExecutionResult, result_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Result not found")
    execution = db.get(Execution, row.execution_id)
    db.delete(row)
    db.commit()
    if execution is not None:
        execution_service.recompute_execution_counts(db, execution)


@router.patch(
    "/results/{result_id}/review",
    response_model=ExecutionResultOut,
    summary="Manually review and override a result outcome",
)
def review_result(
    result_id: int, payload: ReviewUpdate, db: Session = Depends(get_db)
) -> dict:
    row = db.get(ExecutionResult, result_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Result not found")

    row.manual_outcome = payload.outcome
    row.manually_reviewed = True
    row.review_notes = payload.notes
    row.reviewed_at = utcnow()
    db.commit()

    execution = db.get(Execution, row.execution_id)
    if execution is not None:
        execution_service.recompute_execution_counts(db, execution)

    db.refresh(row)
    return execution_service.result_to_dict(row)
