"""In-memory sliding-window rate limiting for LLM-triggering endpoints."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from config import settings


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._events: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_seconds: float = 60.0) -> bool:
        now = time.monotonic()
        with self._lock:
            events = self._events[key]
            while events and now - events[0] >= window_seconds:
                events.popleft()
            if len(events) >= limit:
                return False
            events.append(now)
            return True


_limiter = SlidingWindowLimiter()


def llm_rate_limit(request: Request) -> None:
    """FastAPI dependency. Set RATE_LIMIT_PER_MINUTE=0 to disable."""
    limit = settings.rate_limit_per_minute
    if limit <= 0:
        return
    client = request.client.host if request.client else "unknown"
    key = f"{client}:{request.url.path}"
    if not _limiter.allow(key, limit):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded. Please wait before starting more tests.",
            headers={"Retry-After": "60"},
        )
