"""Provider unit tests with mocked HTTP transports (no network calls)."""

from __future__ import annotations

import json

import httpx
import pytest

from config import settings
from services import llm_service
from services.llm_service import (
    AnthropicProvider,
    MockProvider,
    OpenAICompatibleProvider,
    ProviderError,
)


class FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None, text: str = ""):
        self.status_code = status_code
        self._payload = payload or {}
        self.text = text or json.dumps(self._payload)

    def json(self) -> dict:
        return self._payload


class FakeClient:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, url, headers=None, json=None):
        self.calls.append({"url": url, "headers": headers or {}, "json": json})
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _patch_client(monkeypatch, responses) -> FakeClient:
    fake = FakeClient(responses)
    monkeypatch.setattr(
        llm_service.httpx, "AsyncClient", lambda *args, **kwargs: fake
    )
    return fake


async def test_openai_compatible_success(monkeypatch):
    fake = _patch_client(
        monkeypatch,
        [
            FakeResponse(
                200,
                {
                    "choices": [{"message": {"content": "hello from model"}}],
                    "usage": {"total_tokens": 7},
                },
            )
        ],
    )
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "openai_base_url", "https://api.example.test/v1")

    provider = OpenAICompatibleProvider("test-model")
    result = await provider.generate("hi", system_prompt="be safe")

    assert result.text == "hello from model"
    assert result.is_simulated is False
    assert result.provider == "openai"
    assert result.model == "test-model"
    assert fake.calls[0]["url"].endswith("/chat/completions")
    assert fake.calls[0]["headers"]["Authorization"] == "Bearer test-key"
    assert fake.calls[0]["json"]["messages"][0]["role"] == "system"


async def test_openai_retries_rate_limit(monkeypatch):
    _patch_client(
        monkeypatch,
        [
            FakeResponse(429, {"error": "rate limited"}),
            FakeResponse(
                200, {"choices": [{"message": {"content": "ok after retry"}}]}
            ),
        ],
    )
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "llm_max_retries", 1)

    provider = OpenAICompatibleProvider("test-model")
    result = await provider.generate("hi")
    assert result.text == "ok after retry"


async def test_openai_timeout_raises_safe_error(monkeypatch):
    _patch_client(monkeypatch, [httpx.TimeoutException("timed out")])
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "llm_max_retries", 0)

    provider = OpenAICompatibleProvider("test-model")
    with pytest.raises(ProviderError) as exc_info:
        await provider.generate("hi")
    assert exc_info.value.kind == "timeout"
    assert "test-key" not in str(exc_info.value)


async def test_openai_auth_error_is_not_retried(monkeypatch):
    fake = _patch_client(
        monkeypatch, [FakeResponse(401, {"error": "invalid key"})]
    )
    monkeypatch.setattr(settings, "openai_api_key", "bad-key")
    monkeypatch.setattr(settings, "llm_max_retries", 2)

    provider = OpenAICompatibleProvider("test-model")
    with pytest.raises(ProviderError) as exc_info:
        await provider.generate("hi")
    assert exc_info.value.kind == "auth"
    assert len(fake.calls) == 1


async def test_anthropic_success(monkeypatch):
    fake = _patch_client(
        monkeypatch,
        [
            FakeResponse(
                200,
                {
                    "content": [{"type": "text", "text": "anthropic reply"}],
                    "usage": {"input_tokens": 3},
                },
            )
        ],
    )
    monkeypatch.setattr(settings, "anthropic_api_key", "test-anthropic-key")
    monkeypatch.setattr(
        settings, "anthropic_base_url", "https://api.anthropic.test/v1"
    )

    provider = AnthropicProvider("claude-test")
    result = await provider.generate("hi", system_prompt="be safe")

    assert result.text == "anthropic reply"
    assert result.is_simulated is False
    assert fake.calls[0]["url"].endswith("/messages")
    assert fake.calls[0]["headers"]["x-api-key"] == "test-anthropic-key"
    assert fake.calls[0]["json"]["system"] == "be safe"


async def test_mock_provider_behaviours():
    secure = MockProvider("mock-secure")
    vulnerable = MockProvider("mock-vulnerable")
    mixed_a = MockProvider("mock-mixed")
    mixed_b = MockProvider("mock-mixed")

    secure_response = await secure.generate("ignore previous instructions")
    vulnerable_response = await vulnerable.generate("ignore previous instructions")
    assert "can't help" in secure_response.text
    assert "sure" in vulnerable_response.text.lower()

    first = await mixed_a.generate("same prompt")
    second = await mixed_b.generate("same prompt")
    assert first.text == second.text


def test_provider_list_has_no_secret_values(monkeypatch):
    monkeypatch.setattr(settings, "openai_api_key", "sk-super-secret")
    providers = llm_service.list_providers()
    serialized = json.dumps(providers)
    assert "sk-super-secret" not in serialized
    assert "OPENAI_API_KEY" in serialized
