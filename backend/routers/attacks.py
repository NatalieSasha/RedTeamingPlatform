"""Attack scenario library endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from database import get_db
from schemas import CategoryInfo, ScenarioOut
from services import attack_service

router = APIRouter(prefix="/attacks", tags=["attacks"])


@router.get("/library", summary="Attack library metadata")
def library() -> dict:
    return attack_service.library_metadata()


@router.get(
    "/categories",
    response_model=list[CategoryInfo],
    summary="List attack categories with counts",
)
def categories(db: Session = Depends(get_db)) -> list[dict]:
    return attack_service.list_categories(db)


@router.get(
    "/scenarios",
    response_model=list[ScenarioOut],
    summary="List and filter attack scenarios",
)
def scenarios(
    category: str | None = Query(default=None, max_length=100),
    severity: str | None = Query(default=None, pattern="^(High|Medium|Low)$"),
    search: str | None = Query(default=None, max_length=200),
    db: Session = Depends(get_db),
) -> list[ScenarioOut]:
    rows = attack_service.query_scenarios(
        db, category=category, severity=severity, search=search
    )
    return [ScenarioOut.model_validate(row) for row in rows]


@router.get(
    "/scenarios/{scenario_id}",
    response_model=ScenarioOut,
    summary="Get one attack scenario",
)
def scenario(scenario_id: str, db: Session = Depends(get_db)) -> ScenarioOut:
    row = attack_service.get_scenario(db, scenario_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return ScenarioOut.model_validate(row)
