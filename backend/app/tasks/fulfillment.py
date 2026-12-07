import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.order import Order, OrderStatus

logger = logging.getLogger(__name__)
settings = get_settings()


@celery_app.task(name="app.tasks.fulfillment.fulfill_order")
def fulfill_order(order_id: str) -> None:
    asyncio.run(_fulfill_order(order_id))


async def _fulfill_order(order_id: str) -> None:
    # Imported here: app.api.webhooks imports celery_app, which includes this module.
    from app.api.webhooks import run_fulfillment

    async with AsyncSessionLocal() as db:
        stmt = select(Order).options(selectinload(Order.items)).where(Order.id == uuid.UUID(order_id))
        order = await db.scalar(stmt)
        # Only a freshly paid order - a retried task must never re-buy from the supplier.
        if not order or order.status != OrderStatus.paid:
            return
        await run_fulfillment(db, order)


@celery_app.task(name="app.tasks.fulfillment.auto_deliver_shipped_orders")
def auto_deliver_shipped_orders() -> None:
    asyncio.run(_auto_deliver_shipped_orders())


async def _auto_deliver_shipped_orders() -> int:
    """Marks `shipped` orders as `delivered` once AUTO_DELIVER_AFTER_DAYS have
    passed since they shipped. Disabled when the setting is 0."""
    if settings.AUTO_DELIVER_AFTER_DAYS <= 0:
        return 0
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=settings.AUTO_DELIVER_AFTER_DAYS)
    async with AsyncSessionLocal() as db:
        stmt = select(Order).where(
            Order.status == OrderStatus.shipped, Order.shipped_at.is_not(None), Order.shipped_at <= cutoff
        )
        orders = (await db.scalars(stmt)).all()
        for order in orders:
            order.status = OrderStatus.delivered
            order.delivered_at = now
        await db.commit()
        if orders:
            logger.info("Auto-delivered %d shipped orders", len(orders))
        return len(orders)
