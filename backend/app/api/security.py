import secrets
import time
from collections import defaultdict, deque
from urllib.parse import urlparse

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import get_settings

STATE_CHANGING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# (path_prefix, max_requests, window_seconds)
RATE_LIMIT_RULES: list[tuple[str, int, int]] = [
    ("/auth/login", 20, 300),
    ("/api/demo/enter", 20, 300),
    ("/api/sync", 20, 300),
    ("/api/notes/", 30, 300),
    ("/api/fork/", 40, 300),
    ("/api/", 240, 300),
]


def _client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip and cf_ip.strip():
        return cf_ip.strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def _origin_host(url: str) -> str:
    parsed = urlparse(url)
    return f"{parsed.scheme}://{parsed.netloc}".lower() if parsed.scheme and parsed.netloc else ""


class SecurityMiddleware(BaseHTTPMiddleware):
    """Enforces Cloudflare origin checks, per-IP rate limits, CSRF checks, and security headers."""

    def __init__(self, app):
        super().__init__(app)
        self._buckets: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def reset_rate_limits(self) -> None:
        self._buckets.clear()

    def _check_origin_verify(self, request: Request) -> bool:
        if request.url.path == "/api/health":
            return True
        expected = get_settings().origin_verify_secret.strip()
        if not expected:
            return True
        provided = request.headers.get("x-origin-verify", "").strip()
        return bool(provided) and secrets.compare_digest(provided, expected)

    def _check_rate_limit(self, ip: str, path: str) -> bool:
        if path == "/api/health" or path.startswith("/api/webhooks/"):
            return True
        now = time.monotonic()
        for prefix, limit, window in RATE_LIMIT_RULES:
            if path.startswith(prefix):
                key = (ip, prefix)
                dq = self._buckets[key]
                cutoff = now - window
                while dq and dq[0] < cutoff:
                    dq.popleft()
                if len(dq) >= limit:
                    return False
                dq.append(now)
                break
        return True

    def _check_origin(self, request: Request) -> bool:
        if request.method not in STATE_CHANGING_METHODS:
            return True
        path = request.url.path
        if path.startswith("/api/webhooks/"):
            return True
        origin = request.headers.get("origin")
        if not origin:
            return True

        settings = get_settings()
        allowed = {
            _origin_host(settings.frontend_url),
            _origin_host(settings.backend_url),
            f"{request.url.scheme}://{request.url.netloc}".lower(),
        }
        if not settings.is_production:
            allowed.update(
                {"http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000"}
            )
        return origin.rstrip("/").lower() in allowed

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if not self._check_origin_verify(request):
            return JSONResponse({"detail": "Forbidden"}, status_code=403)

        if not self._check_origin(request):
            return JSONResponse({"detail": "Cross-origin request blocked"}, status_code=403)

        ip = _client_ip(request)
        if not self._check_rate_limit(ip, path):
            return JSONResponse(
                {"detail": "Too many requests; please wait a moment and try again."},
                status_code=429,
            )

        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        return response
