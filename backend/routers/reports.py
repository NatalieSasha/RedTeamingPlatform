"""Structured report endpoints (JSON and CSV)."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from database import get_db
from services import report_service

router = APIRouter(prefix="/reports", tags=["reports"])


def _get_report(db: Session, execution_id: int) -> dict:
    try:
        return report_service.build_report(db, execution_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Execution not found") from exc


@router.get("/{execution_id}", summary="Structured JSON report")
def get_report(execution_id: int, db: Session = Depends(get_db)) -> Response:
    report = _get_report(db, execution_id)
    return Response(
        content=json.dumps(report, default=str, indent=2),
        media_type="application/json",
    )


@router.get("/{execution_id}/json", summary="Download JSON report")
def download_json(execution_id: int, db: Session = Depends(get_db)) -> Response:
    report = _get_report(db, execution_id)
    return Response(
        content=json.dumps(report, default=str, indent=2),
        media_type="application/json",
        headers={
            "Content-Disposition": (
                f'attachment; filename="redteam_report_{execution_id}.json"'
            )
        },
    )


@router.get("/{execution_id}/csv", summary="Download CSV report")
def download_csv(execution_id: int, db: Session = Depends(get_db)) -> Response:
    report = _get_report(db, execution_id)
    return Response(
        content=report_service.report_to_csv(report),
        media_type="text/csv",
        headers={
            "Content-Disposition": (
                f'attachment; filename="redteam_report_{execution_id}.csv"'
            )
        },
    )
