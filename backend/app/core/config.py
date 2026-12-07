from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    PROJECT_NAME: str = "AISH"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str
    REDIS_URL: str = "redis://localhost:6379/0"
    # Separate from REDIS_URL on purpose: rate limiting doesn't need to share Redis
    # with the Celery broker, and defaulting to in-process memory means the API
    # still works (single-process/dev) without Redis running at all. Point this at
    # a real redis:// URI in production so limits are enforced across all workers.
    RATE_LIMIT_STORAGE_URI: str = "memory://"

    SECRET_KEY: str
    CREDENTIALS_ENCRYPTION_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24

    ALIEXPRESS_APP_KEY: str | None = None
    ALIEXPRESS_APP_SECRET: str | None = None
    # Must match, character-for-character, the "Callback URL" registered for this
    # app in the AliExpress App Console - AliExpress rejects the OAuth redirect
    # otherwise. Override via env for local testing (e.g. an ngrok URL).
    ALIEXPRESS_REDIRECT_URI: str = "https://api.aishmoda.com/api/v1/integrations/aliexpress/callback"
    # Where the OAuth callback sends the admin's browser after linking (or failing
    # to link) the AliExpress dropshipper account.
    ADMIN_URL: str = "http://localhost:5190"
    AMAZON_ACCESS_KEY: str | None = None
    AMAZON_SECRET_KEY: str | None = None
    AMAZON_PARTNER_TAG: str | None = None
    RAPIDAPI_KEY: str | None = None

    STRIPE_SECRET_KEY: str | None = None
    STRIPE_WEBHOOK_SECRET: str | None = None
    # Where Stripe Checkout sends the customer back after paying/canceling.
    FRONTEND_URL: str = "http://localhost:5180"
    # Where password-reset emails link to (the storefront's reset-password page).
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM_EMAIL: str = "no-reply@aishmoda.com"
    SMTP_USE_TLS: bool = True

    DEFAULT_MARGIN_PERCENT: float = 30.0
    # Real shein.com checkout thresholds (confirmed 2026-09 via Shein's own FAQ
    # for a US shipping address): standard shipping is free once the order
    # total reaches this amount, otherwise it costs SHEIN_STANDARD_SHIPPING_COST.
    # Per that FAQ, $15 free shipping only applies Thursdays, Sundays, and a
    # customer's first order - every other day (5 of 7) the real threshold is
    # $29. Since fulfillment day isn't known/controlled at pricing time, this
    # uses the $29 threshold that applies most of the week, so margin holds up
    # regardless of which day the manual purchase happens - pricing to the $15
    # day would silently eat margin the other 5 days. Since Shein fulfillment
    # is a manual purchase (no order-placement API), this is baked into the
    # sale price at import time rather than left as an unmodeled cost.
    SHEIN_FREE_SHIPPING_THRESHOLD: float = 29.0
    SHEIN_STANDARD_SHIPPING_COST: float = 3.99
    DEFAULT_SHIPPING_COST: float = 0.0
    DEFAULT_TAX_PERCENT: float = 0.0
    BASE_CURRENCY: str = "USD"
    STORE_CURRENCY: str = "USD"

    # Where operational alerts go: every paid order that needs a human to buy
    # it from the supplier (Shein/eBay/Amazon, or a failed AliExpress API
    # purchase), return requests, and contact-form messages. Unset = those
    # emails are skipped (logged), same as every other email without SMTP.
    ADMIN_NOTIFICATION_EMAIL: str | None = None
    # Public support address shown to customers (contact page, emails).
    SUPPORT_EMAIL: str = "soporte@aishmoda.com"

    # Stripe Tax: when true, Checkout computes US sales tax from the customer's
    # shipping address (requires Stripe Tax to be activated in the Stripe
    # dashboard, with the states where the business is registered to collect).
    STRIPE_AUTOMATIC_TAX: bool = False
    # Product tax code sent with every line item. txcd_30011000 = "Clothing and
    # footwear". Leave empty to use the default tax code set in Stripe Tax settings.
    STRIPE_TAX_CODE: str | None = "txcd_30011000"

    # Run supplier fulfillment in a Celery task instead of inside the Stripe
    # webhook request. Turn on in production (needs the worker running); when
    # the broker can't be reached it falls back to dispatching inline.
    FULFILLMENT_ASYNC: bool = False
    # Shipped orders are moved to `delivered` automatically after this many
    # days without any change. 0 disables it (only the admin marks delivered).
    AUTO_DELIVER_AFTER_DAYS: int = 0
    # When true, admins without 2FA enabled can only reach /auth/2fa/* (to turn it on), not /admin/*.
    REQUIRE_ADMIN_2FA: bool = False

    # Error monitoring (https://sentry.io). Unset = disabled.
    SENTRY_DSN: str | None = None
    SENTRY_ENVIRONMENT: str = "production"

    CORS_ORIGINS: list[str] = ["*"]

    @property
    def SYNC_DATABASE_URL(self) -> str:
        return self.DATABASE_URL.replace("+asyncpg", "+psycopg2")


@lru_cache
def get_settings() -> Settings:
    return Settings()
