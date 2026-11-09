"""Provider status and saved model configuration endpoints.

Saved configurations never contain API secrets - only the *name* of the
environment variable that holds the secret.
"""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import ModelConfig
from schemas import ModelConfigCreate, ModelConfigOut, ProviderInfo
from services.llm_service import list_providers

router = APIRouter(tags=["providers"])

ENV_NAME_PATTERN = re.compile(r"^[A-Z][A-Z0-9_]*$")


@router.get(
    "/providers",
    response_model=list[ProviderInfo],
    summary="List providers and whether they are configured",
)
def providers() -> list[dict]:
    return list_providers()


@router.get(
    "/model-configs",
    response_model=list[ModelConfigOut],
    summary="List saved model configurations",
)
def list_model_configs(db: Session = Depends(get_db)) -> list[ModelConfigOut]:
    rows = db.query(ModelConfig).order_by(ModelConfig.id).all()
    return [ModelConfigOut.model_validate(row) for row in rows]


@router.post(
    "/model-configs",
    response_model=ModelConfigOut,
    status_code=201,
    summary="Save a model configuration (no secrets stored)",
)
def create_model_config(
    payload: ModelConfigCreate, db: Session = Depends(get_db)
) -> ModelConfigOut:
    if payload.api_key_env and not ENV_NAME_PATTERN.fullmatch(payload.api_key_env):
        raise HTTPException(
            status_code=422,
            detail=(
                "api_key_env must be the NAME of an environment variable "
                "(for example OPENAI_API_KEY), not a secret value."
            ),
        )
    if db.query(ModelConfig).filter(ModelConfig.name == payload.name).first():
        raise HTTPException(
            status_code=409, detail="A model configuration with that name exists"
        )
    if payload.is_default:
        db.query(ModelConfig).update({ModelConfig.is_default: False})

    row = ModelConfig(
        name=payload.name,
        provider=payload.provider,
        model_name=payload.model_name,
        base_url=payload.base_url,
        api_key_env=payload.api_key_env,
        is_default=payload.is_default,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return ModelConfigOut.model_validate(row)


@router.delete(
    "/model-configs/{config_id}",
    status_code=204,
    summary="Delete a saved model configuration",
)
def delete_model_config(config_id: int, db: Session = Depends(get_db)) -> None:
    row = db.get(ModelConfig, config_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Model configuration not found")
    db.delete(row)
    db.commit()
