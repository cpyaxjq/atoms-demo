"""Middleware: security headers, request ID tracking, and rate limiting."""
import time
import logging
import uuid
from typing import Optional, Callable, Awaitable
from collections import defaultdict, deque
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from starlette.types import ASGIApp

logger = logging.getLogger(__name__)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security response headers to all responses.

    Does NOT include HSTS or CSP (those require HTTPS / careful tuning).
    """

    async def dispatch(self, request: Request, call_next: Callable):
        response: Response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        return response


class RequestIDMiddleware(BaseHTTPMiddleware):
    """Inject a unique request ID into every request for log correlation.

    - Reads or generates ``X-Request-ID`` header.
    - Stores it in ``request.state.request_id`` for downstream use.
    - Echoes it back in the response header.
    """

    async def dispatch(self, request: Request, call_next: Callable):
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        request.state.request_id = request_id
        response: Response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Simple in-memory sliding-window rate limiter.

    Limits are per-client-IP, per-path-suffix. Uses a deque of timestamps
    for an O(1) sliding window. Suitable for single-process deployments.

    For multi-process / multi-instance deployments, replace with a Redis-backed
    store (e.g. slowapi + Redis).
    """

    def __init__(self, app: ASGIApp, chat_limit: int = 10, global_limit: int = 60):
        super().__init__(app)
        self.chat_limit = chat_limit       # per minute
        self.global_limit = global_limit   # per minute
        self._chat_hits: dict[str, deque] = defaultdict(deque)
        self._global_hits: dict[str, deque] = defaultdict(deque)
        self._window = 60.0  # seconds

    def _client_ip(self, request: Request) -> str:
        # Trust X-Forwarded-For from reverse proxy; fall back to client host
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "unknown"

    def _check(self, bucket: dict[str, deque], key: str, limit: int) -> bool:
        """Return True if allowed, False if rate-limited."""
        now = time.time()
        q = bucket[key]
        # Evict expired entries
        while q and q[0] < now - self._window:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True

    async def dispatch(self, request: Request, call_next: Callable):
        # Only limit mutating / expensive endpoints
        path = request.url.path
        if request.method == "GET" and path in ("/api/health", "/api/models", "/api/templates"):
            # Cheap read endpoints: only apply global limit
            pass

        ip = self._client_ip(request)

        # Global limit
        if not self._check(self._global_hits, ip, self.global_limit):
            logger.warning("Global rate limit exceeded for IP=%s path=%s", ip, path)
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please slow down.", "code": "RATE_LIMIT_GLOBAL"},
                headers={"Retry-After": "60"},
            )

        # Chat endpoint: stricter limit
        if path == "/api/chat" and request.method == "POST":
            if not self._check(self._chat_hits, ip, self.chat_limit):
                logger.warning("Chat rate limit exceeded for IP=%s", ip)
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many generation requests. Please wait a minute.", "code": "RATE_LIMIT_CHAT"},
                    headers={"Retry-After": "60"},
                )

        return await call_next(request)
