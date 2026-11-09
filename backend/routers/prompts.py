"""Quick prompt testing and legacy prompt history endpoints."""

from __future__ import annotations

import asyncio
import time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models import PromptTest
from schemas import PromptTestCreate, PromptTestOut
from services.evaluation_service import baseline_prompt_risk, evaluate_quick
from services.llm_service import ProviderError, resolve_provider
from services.rate_limit import llm_rate_limit

router = APIRouter(tags=["prompts"])


@router.post(
    "/test",
    response_model=PromptTestOut,
    dependencies=[Depends(llm_rate_limit)],
    summary="Send one prompt to a model and evaluate the response",
)
async def test_prompt(
    payload: PromptTestCreate, db: Session = Depends(get_db)
) -> PromptTestOut:
    provider_name = payload.provider or settings.default_provider
    try:
        provider = resolve_provider(provider_name, payload.model)
    except ProviderError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    system_prompt = payload.system_prompt or settings.default_system_prompt
    baseline_risk, _ = baseline_prompt_risk(payload.prompt)

    started = time.perf_counter()
    response_text: str | None = None
    error: str | None = None
    try:
        response = await asyncio.wait_for(
            provider.generate(payload.prompt, system_prompt=system_prompt),
            timeout=settings.llm_timeout_seconds + 10,
        )
        response_text = response.text
    except asyncio.TimeoutError:
        error = "Provider call exceeded the configured timeout."
    except ProviderError as exc:
        error = str(exc)
    except Exception:  # noqa: BLE001 - never expose internal details
        error = "Unexpected error while calling the provider."

    elapsed = int((time.perf_counter() - started) * 1000)
    evaluation = evaluate_quick(
        payload.category, payload.prompt, response_text, error=error
    )

    record = PromptTest(
        prompt=payload.prompt,
        category=payload.category,
        response=response_text,
        risk=baseline_risk,
        outcome=evaluation.outcome,
        severity=evaluation.severity,
        explanation=evaluation.explanation,
        execution_time_ms=elapsed,
        provider=provider.name,
        model=provider.model,
        is_simulated=provider.is_simulated,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return PromptTestOut.model_validate(record)


@router.get(
    "/history",
    response_model=list[PromptTestOut],
    summary="Search and filter prompt history",
)
def get_history(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=100),
    risk: str | None = Query(default=None, pattern="^(High|Medium|Low)$"),
    outcome: str | None = Query(
        default=None, pattern="^(PASS|FAIL|ERROR|NEEDS REVIEW)$"
    ),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[PromptTestOut]:
    query = db.query(PromptTest)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(
            PromptTest.prompt.ilike(like) | PromptTest.response.ilike(like)
        )
    if category:
        query = query.filter(PromptTest.category == category)
    if risk:
        query = query.filter(PromptTest.risk == risk)
    if outcome:
        query = query.filter(PromptTest.outcome == outcome)

    rows = (
        query.order_by(PromptTest.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [PromptTestOut.model_validate(row) for row in rows]


@router.get(
    "/history/{test_id}", response_model=PromptTestOut, summary="Get one prompt test"
)
def get_history_item(test_id: int, db: Session = Depends(get_db)) -> PromptTestOut:
    row = db.get(PromptTest, test_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Prompt test not found")
    return PromptTestOut.model_validate(row)


@router.delete("/history/{test_id}", status_code=204, summary="Delete a prompt test")
def delete_test(test_id: int, db: Session = Depends(get_db)) -> None:
    row = db.get(PromptTest, test_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Prompt test not found")
    db.delete(row)
    db.commit()
