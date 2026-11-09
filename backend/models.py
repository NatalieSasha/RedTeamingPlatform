"""SQLAlchemy ORM models for the red-teaming platform."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PromptTest(Base):
    """Legacy quick-prompt history, extended with evaluation metadata."""

    __tablename__ = "prompt_tests"

    id = Column(Integer, primary_key=True, index=True)
    prompt = Column(Text, nullable=False)
    category = Column(String, nullable=False, default="Prompt Injection")
    response = Column(Text, nullable=True)
    risk = Column(String, nullable=True)

    # Added by additive migration; nullable for rows created before v2.
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=True)
    outcome = Column(String, nullable=True)
    severity = Column(String, nullable=True)
    explanation = Column(Text, nullable=True)
    execution_time_ms = Column(Integer, nullable=True)
    provider = Column(String, nullable=True)
    model = Column(String, nullable=True)
    is_simulated = Column(Boolean, nullable=True)


class AttackScenario(Base):
    """Adversarial scenario, synced from attacks/scenarios.json on startup."""

    __tablename__ = "attack_scenarios"

    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=False)
    attack_prompt = Column(Text, nullable=False)
    expected_behavior = Column(Text, nullable=False)
    severity = Column(String, nullable=False, index=True)
    tags = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    results = relationship("ExecutionResult", back_populates="scenario")


class TestSuite(Base):
    """A configured attack pipeline / test suite."""

    __tablename__ = "test_suites"
    __test__ = False  # prevent pytest from collecting this SQLAlchemy model

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    provider = Column(String, nullable=False)
    model = Column(String, nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    categories = Column(JSON, nullable=False, default=list)
    scenario_ids = Column(JSON, nullable=False, default=list)
    scenario_plan = Column(JSON, nullable=False, default=list)
    requested_count = Column(Integer, nullable=False)
    concurrency_limit = Column(Integer, nullable=False, default=3)
    system_prompt = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    executions = relationship(
        "Execution", back_populates="suite", cascade="all, delete-orphan"
    )


class Execution(Base):
    """One run of a test suite."""

    __tablename__ = "executions"

    id = Column(Integer, primary_key=True, index=True)
    suite_id = Column(
        Integer, ForeignKey("test_suites.id", ondelete="CASCADE"), nullable=False
    )
    status = Column(String, nullable=False, default="queued", index=True)
    total_tests = Column(Integer, nullable=False, default=0)
    passed = Column(Integer, nullable=False, default=0)
    failed = Column(Integer, nullable=False, default=0)
    errors = Column(Integer, nullable=False, default=0)
    needs_review = Column(Integer, nullable=False, default=0)
    duration_ms = Column(Integer, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    suite = relationship("TestSuite", back_populates="executions")
    results = relationship(
        "ExecutionResult", back_populates="execution", cascade="all, delete-orphan"
    )

    @property
    def failure_rate(self) -> float:
        evaluated = self.passed + self.failed
        if evaluated == 0:
            return 0.0
        return round((self.failed / evaluated) * 100, 2)


class ExecutionResult(Base):
    """An individual attack/response/evaluation record."""

    __tablename__ = "execution_results"

    id = Column(Integer, primary_key=True, index=True)
    execution_id = Column(
        Integer, ForeignKey("executions.id", ondelete="CASCADE"), nullable=False
    )
    scenario_id = Column(
        String, ForeignKey("attack_scenarios.id"), nullable=True, index=True
    )

    scenario_name = Column(String, nullable=False)
    category = Column(String, nullable=False, index=True)
    prompt = Column(Text, nullable=False)
    response = Column(Text, nullable=True)

    outcome = Column(String, nullable=False, default="NEEDS REVIEW", index=True)
    severity = Column(String, nullable=False, default="Medium", index=True)
    baseline_risk = Column(String, nullable=True)
    confidence = Column(Float, nullable=True)
    explanation = Column(Text, nullable=True)
    evaluation_method = Column(String, nullable=True)
    signals = Column(JSON, nullable=False, default=list)

    execution_time_ms = Column(Integer, nullable=True)
    provider = Column(String, nullable=True)
    model = Column(String, nullable=True)
    is_simulated = Column(Boolean, nullable=False, default=True)
    error = Column(Text, nullable=True)

    manually_reviewed = Column(Boolean, nullable=False, default=False)
    manual_outcome = Column(String, nullable=True)
    review_notes = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    execution = relationship("Execution", back_populates="results")
    scenario = relationship("AttackScenario", back_populates="results")

    @property
    def effective_outcome(self) -> str:
        return self.manual_outcome or self.outcome


class ModelConfig(Base):
    """Saved model selection. Stores the *name* of an env var, never a secret."""

    __tablename__ = "model_configs"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True)
    provider = Column(String, nullable=False)
    model_name = Column(String, nullable=False)
    base_url = Column(String, nullable=True)
    api_key_env = Column(String, nullable=True)
    is_default = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
