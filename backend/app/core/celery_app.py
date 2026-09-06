from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "tienda_abelina",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.tasks.sync_products", "app.tasks.sync_stock"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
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
}
