from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "tienda_abelina",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.tasks.sync_products", "app.tasks.sync_stock", "app.tasks.abandoned_carts"],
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
}
