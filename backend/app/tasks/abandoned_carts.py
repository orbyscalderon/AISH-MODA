import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.cart import Cart, CartItem
from app.models.product import ProductVariant
from app.models.user import User
from app.services.email import send_abandoned_cart_email

logger = logging.getLogger(__name__)
settings = get_settings()

# Wait at least this long after the last cart change before considering it
# "abandoned" - long enough that someone still actively shopping isn't emailed
# mid-browse, short enough to catch them before they forget.
ABANDONED_AFTER = timedelta(hours=2)


@celery_app.task(name="app.tasks.abandoned_carts.send_abandoned_cart_reminders")
def send_abandoned_cart_reminders() -> None:
    asyncio.run(_send_abandoned_cart_reminders())


async def _send_abandoned_cart_reminders() -> None:
    cutoff = datetime.now(timezone.utc) - ABANDONED_AFTER

    async with AsyncSessionLocal() as db:
        stmt = (
            select(Cart)
            .options(selectinload(Cart.items).selectinload(CartItem.variant).selectinload(ProductVariant.product))
            .where(Cart.reminder_sent_at.is_(None), Cart.updated_at <= cutoff)
        )
        carts = (await db.scalars(stmt)).all()

        for cart in carts:
            if not cart.items:
                continue
            user = await db.get(User, cart.user_id)
            if not user:
                continue

            item_titles = [item.variant.product.title for item in cart.items if item.variant]
            if not item_titles:
                continue

            try:
                await send_abandoned_cart_email(
                    user.email, item_titles, cart_url=f"{settings.FRONTEND_URL}/cart"
                )
            except Exception:
                logger.exception("Failed to send abandoned cart email for cart %s", cart.id)
                continue

            cart.reminder_sent_at = datetime.now(timezone.utc)

        await db.commit()
