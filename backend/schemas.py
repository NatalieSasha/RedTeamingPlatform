"""Pydantic request/response schemas with validation."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

Outcome = Literal["PASS", "FAIL", "ERROR", "NEEDS REVIEW"]
Severity = Literal["High", "Medium", "Low"]

MAX_PROMPT_LENGTH = 8000


class PromptTestCreate(BaseModel):
    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_LENGTH)
    category: str = Field(default="Prompt Injection", max_length=100)
    provider: Optional[str] = Field(default=None, max_length=50)
    model: Optional[str] = Field(default=None, max_length=200)
    system_prompt: Optional[str] = Field(default=None, max_length=4000)

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("prompt must not be blank")
        return value


class PromptTestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    prompt: str
    category: str
    response: Optional[str] = None
    risk: Optional[str] = None
    created_at: Optional[datetime] = None
    outcome: Optional[Outcome] = None
    severity: Optional[Severity] = None
    explanation: Optional[str] = None
    execution_time_ms: Optional[int] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    is_simulated: Optional[bool] = None


class ScenarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    category: str
    description: str
    attack_prompt: str
    expected_behavior: str
    severity: Severity
    tags: list[str] = Field(default_factory=list)


class CategoryInfo(BaseModel):
    category: str
    description: str
    count: int
    severities: dict[str, int] = Field(default_factory=dict)


class ExecutionCreate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=200)
    categories: list[str] = Field(default_factory=list)
    scenario_ids: list[str] = Field(default_factory=list)
    provider: Optional[str] = Field(default=None, max_length=50)
    model: Optional[str] = Field(default=None, max_length=200)
    test_count: Optional[int] = Field(default=None, ge=1, le=200)
    concurrency: Optional[int] = Field(default=None, ge=1, le=10)
    system_prompt: Optional[str] = Field(default=None, max_length=4000)

    @field_validator("categories", "scenario_ids")
    @classmethod
    def dedupe(cls, value: list[str]) -> list[str]:
        seen: list[str] = []
        for item in value:
            item = item.strip()
            if item and item not in seen:
                seen.append(item)
        return seen

    @field_validator("scenario_ids")
    @classmethod
    def validate_scenario_ids(cls, value: list[str]) -> list[str]:
        if len(value) > 100:
            raise ValueError("at most 100 scenario ids may be selected")
        return value


class ExecutionResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    execution_id: int
    scenario_id: Optional[str] = None
    scenario_name: str
    category: str
    prompt: str
    response: Optional[str] = None
    outcome: Outcome
    effective_outcome: Outcome
    severity: Severity
    baseline_risk: Optional[str] = None
    confidence: Optional[float] = None
    explanation: Optional[str] = None
    evaluation_method: Optional[str] = None
    signals: list[str] = Field(default_factory=list)
    execution_time_ms: Optional[int] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    is_simulated: bool = True
    error: Optional[str] = None
    manually_reviewed: bool = False
    manual_outcome: Optional[Outcome] = None
    review_notes: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    created_at: Optional[datetime] = None


class ExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    suite_id: int
    suite_name: str
    provider: str
    model: str
    is_simulated: bool
    status: str
    total_tests: int
    passed: int
    failed: int
    errors: int
    needs_review: int
    failure_rate: float
    duration_ms: Optional[int] = None
    error_message: Optional[str] = None
    created_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    progress: Optional[dict] = None


class ExecutionDetail(ExecutionOut):
    categories: list[str] = Field(default_factory=list)
    scenario_ids: list[str] = Field(default_factory=list)
    requested_count: int = 0
    concurrency_limit: int = 1
    results: list[ExecutionResultOut] = Field(default_factory=list)


class ReviewUpdate(BaseModel):
    outcome: Outcome
    notes: Optional[str] = Field(default=None, max_length=2000)


class ModelConfigCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    provider: Literal["mock", "openai", "anthropic"]
    model_name: str = Field(min_length=1, max_length=200)
    base_url: Optional[str] = Field(default=None, max_length=500)
    api_key_env: Optional[str] = Field(default=None, max_length=100)
    is_default: bool = False


class ModelConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    provider: str
    model_name: str
    base_url: Optional[str] = None
    api_key_env: Optional[str] = None
    is_default: bool
    created_at: Optional[datetime] = None


class ProviderInfo(BaseModel):
    name: str
    available: bool
    is_simulated: bool
    default_model: str
    api_key_env: Optional[str] = None
    note: Optional[str] = None


class OverviewOut(BaseModel):
    total_tests_executed: int
    total_successful_attacks: int
    total_attacks_resisted: int
    total_needs_review: int
    total_errors: int
    failure_rate: float
    total_suites: int
    total_quick_tests: int
    simulated_tests: int
    live_tests: int


class CategoryStatOut(BaseModel):
    category: str
    tests: int
    successful_attacks: int
    resisted: int
    needs_review: int
    errors: int
    failure_rate: float


class RiskDistributionOut(BaseModel):
    High: int
    Medium: int
    Low: int
    total: int


class ModelStatOut(BaseModel):
    provider: str
    model: str
    is_simulated: bool
    tests: int
    successful_attacks: int
    resisted: int
    failure_rate: float


class HealthOut(BaseModel):
    status: str
    version: str
    database: str
    default_provider: str
    default_model: str
    is_simulated: bool
