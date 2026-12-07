from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api.sitemap import router as sitemap_router
from app.api.v1.router import api_router
from app.api.webhooks import router as webhooks_router
from app.core.config import get_settings
from app.core.rate_limit import limiter

settings = get_settings()

if settings.SENTRY_DSN:
    # Imported lazily so the dependency is only needed where it's switched on.
    import sentry_sdk

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.SENTRY_ENVIRONMENT,
        traces_sample_rate=0.1,
        # Never ship customer emails/addresses/request bodies to Sentry.
        send_default_pii=False,
    )

app = FastAPI(title=settings.PROJECT_NAME)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    # These are safe on every response, JSON or HTML (they don't affect Swagger UI
    # at /docs). CSP is deliberately left out here - this backend serves an API
    # plus /docs/redoc, not customer-facing pages; the actual CSP that matters
    # belongs to frontend/ and admin/ (see their public/_headers on Cloudflare Pages).
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    return response


app.include_router(api_router, prefix=settings.API_V1_PREFIX)
# Not versioned under /api/v1 on purpose: Stripe's dashboard is configured with a
# single fixed webhook URL, so it shouldn't move if the API version ever changes.
app.include_router(webhooks_router, prefix="/webhooks", tags=["webhooks"])
# Also unversioned - proxied verbatim to /sitemap.xml on the storefront's own domain.
app.include_router(sitemap_router, tags=["sitemap"])


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
