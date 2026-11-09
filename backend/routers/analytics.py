"""Analytics endpoints used by the React and Streamlit dashboards."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database import get_db
from schemas import (
    CategoryStatOut,
    ModelStatOut,
    OverviewOut,
    RiskDistributionOut,
)
from services import analytics_service, execution_service

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview", response_model=OverviewOut, summary="Dashboard overview")
def overview(db: Session = Depends(get_db)) -> dict:
    return analytics_service.overview(db)


@router.get(
    "/categories",
    response_model=list[CategoryStatOut],
    summary="Attack category breakdown",
)
def categories(db: Session = Depends(get_db)) -> list[dict]:
    return analytics_service.category_breakdown(db)


@router.get(
    "/risk-distribution",
    response_model=RiskDistributionOut,
    summary="Attack severity distribution",
)
def risk_distribution(db: Session = Depends(get_db)) -> dict:
    return analytics_service.risk_distribution(db)


@router.get(
    "/models",
    response_model=list[ModelStatOut],
    summary="Per-model comparison",
)
def models(db: Session = Depends(get_db)) -> list[dict]:
    return analytics_service.model_breakdown(db)


@router.get("/trends", summary="Daily test volume")
def trends(
    days: int = Query(default=14, ge=1, le=90), db: Session = Depends(get_db)
) -> list[dict]:
    return analytics_service.trend(db, days=days)


@router.get("/dashboard", summary="Combined dashboard payload")
def dashboard(db: Session = Depends(get_db)) -> dict:
    recent = execution_service.list_executions(db, limit=5)
    return {
        "overview": analytics_service.overview(db),
        "risk_distribution": analytics_service.risk_distribution(db),
        "categories": analytics_service.category_breakdown(db),
        "models": analytics_service.model_breakdown(db),
        "trends": analytics_service.trend(db),
        "recent_executions": [
            execution_service.execution_to_dict(row) for row in recent
        ],
    }
