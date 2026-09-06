from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

from app.core.config import get_settings

settings = get_settings()


def get_client_ip(request: Request) -> str:
    """Behind Cloudflare, request.client.host is Cloudflare's edge IP, not the
    visitor's - Cloudflare always sets CF-Connecting-IP to the real one on every
    proxied request (it strips/overwrites any client-supplied value), so it's safe
    to trust here even though rate-limit keys aren't a security boundary on their
    own. Falls back to X-Forwarded-For (Railway's own proxy) then the raw socket
    address for local/direct runs with no proxy in front at all.
    """
    cf_ip = request.headers.get("CF-Connecting-IP")
    if cf_ip:
        return cf_ip
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return get_remote_address(request)


# In production set RATE_LIMIT_STORAGE_URI to a redis:// URI so limits are shared
# correctly across multiple Uvicorn/gunicorn worker processes; defaults to an
# in-process memory store so the API works without Redis for local/single-process runs.
limiter = Limiter(key_func=get_client_ip, storage_uri=settings.RATE_LIMIT_STORAGE_URI)
