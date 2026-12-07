from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

if settings.SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.celery import CeleryIntegration

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.SENTRY_ENVIRONMENT,
        integrations=[CeleryIntegration()],
        send_default_pii=False,
    )

celery_app = Celery(
    "aish",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "app.tasks.sync_products",
        "app.tasks.sync_stock",
        "app.tasks.abandoned_carts",
        "app.tasks.fulfillment",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    # Without these, a `.send_task()` call against an unreachable broker (e.g. Redis
    # down) retries with exponential backoff for ~100+ seconds before raising -
    # fail fast instead, callers (like the admin "sync now" endpoints) turn the
    # error into a normal 503 response.
    broker_connection_timeout=3,
    broker_connection_retry=False,
    broker_connection_max_retries=0,
    task_publish_retry=False,
)

celery_app.conf.beat_schedule = {
    "sync-stock-hourly": {
        "task": "app.tasks.sync_stock.sync_all_stock",
        "schedule": crontab(minute=0),
    },
    "sync-products-daily": {
        "task": "app.tasks.sync_products.sync_all_products",
        "schedule": crontab(hour=3, minute=0),
    },
    "abandoned-cart-reminders-hourly": {
        "task": "app.tasks.abandoned_carts.send_abandoned_cart_reminders",
        "schedule": crontab(minute=30),
    },
    # No-op unless AUTO_DELIVER_AFTER_DAYS > 0.
    "auto-deliver-shipped-orders-daily": {
        "task": "app.tasks.fulfillment.auto_deliver_shipped_orders",
        "schedule": crontab(hour=4, minute=0),
    },
}
