"""AI Red-Teaming Platform backend entrypoint."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from config import settings
from database import SessionLocal, engine, init_db
from routers import (
    analytics,
    attacks,
    executions,
    prompts,
    providers,
    reports,
)
from services import attack_service, execution_service
from services.llm_service import ProviderError, resolve_provider

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("redteam")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        synced = attack_service.sync_scenarios(db)
        logger.info("Synced %s attack scenarios from the JSON library", synced)
    finally:
        db.close()

    stale = execution_service.mark_stale_executions()
    if stale:
        logger.warning("Marked %s interrupted execution(s) as failed", stale)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "A lightweight AI security testing and evaluation framework. "
        "Only test models and systems for which you have authorization."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "Authorization"],
)

app.include_router(prompts.router)
app.include_router(attacks.router)
app.include_router(executions.router)
app.include_router(reports.router)
app.include_router(analytics.router)
app.include_router(providers.router)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled application error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Check server logs for details."},
    )


@app.get("/", tags=["health"], summary="Service root")
def home() -> dict:
    return {
        "message": "AI Red-Teaming Platform backend is running",
        "version": settings.app_version,
        "docs": "/docs",
    }


@app.get("/health", tags=["health"], summary="Health and configuration check")
def health() -> dict:
    database_status = "ok"
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        database_status = "error"

    try:
        provider = resolve_provider(settings.default_provider, settings.default_model)
        default_provider = provider.name
        default_model = provider.model
        is_simulated = provider.is_simulated
    except ProviderError:
        default_provider = settings.default_provider
        default_model = settings.default_model
        is_simulated = settings.default_provider == "mock"

    return {
        "status": "ok" if database_status == "ok" else "degraded",
        "version": settings.app_version,
        "database": database_status,
        "default_provider": default_provider,
        "default_model": default_model,
        "is_simulated": is_simulated,
    }
