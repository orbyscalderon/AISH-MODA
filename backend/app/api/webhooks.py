import asyncio
import logging
from decimal import Decimal

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.db.session import get_db
from app.models.order import Order, OrderStatus
from app.models.product import ProductVariant
from app.services.email import send_admin_purchase_needed_email, send_order_confirmation_email
from app.services.fulfillment import fulfill_paid_order
from app.services.payments import verify_webhook_event

logger = logging.getLogger(__name__)
router = APIRouter()
settings = get_settings()

FULFILL_TASK = "app.tasks.fulfillment.fulfill_order"


@router.post("/stripe", status_code=status.HTTP_200_OK)
async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)) -> dict[str, bool]:
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")

    try:
        event = verify_webhook_event(payload, signature)
    except (stripe.error.SignatureVerificationError, ValueError) as exc:
        logger.warning("Rejected Stripe webhook with an invalid signature")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook signature") from exc

    try:
        if event["type"] == "checkout.session.completed":
            await _handle_payment_confirmed(db, event["data"]["object"])
        elif event["type"] == "checkout.session.expired":
            await _handle_payment_abandoned(db, event["data"]["object"])
    except Exception:
        # Logged (and reported to Sentry when configured) before re-raising, so a
        # broken payment confirmation is never silent - Stripe will also retry.
        logger.exception("Stripe webhook %s failed", event.get("type"))
        raise

    return {"received": True}


async def _get_order_by_session(db: AsyncSession, session_id: str) -> Order | None:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.stripe_checkout_session_id == session_id)
    )
    return await db.scalar(stmt)


async def _handle_payment_confirmed(db: AsyncSession, session: dict) -> None:
    order = await _get_order_by_session(db, session["id"])
    if not order or order.status != OrderStatus.pending:
        # Not ours, already processed (Stripe retries webhooks), or in a state
        # that shouldn't be touched again - either way, nothing to do.
        return

    order.status = OrderStatus.paid
    order.stripe_payment_intent_id = session.get("payment_intent")
    amount_tax = (session.get("total_details") or {}).get("amount_tax")
    if amount_tax:
        order.tax_amount = (Decimal(amount_tax) / 100).quantize(Decimal("0.01"))
    await db.commit()

    if settings.FULFILLMENT_ASYNC and await _enqueue_fulfillment(order):
        # The worker dispatches, moves the order to processing, and sends both
        # the confirmation and the admin "purchase needed" emails.
        return

    await run_fulfillment(db, order)


async def _enqueue_fulfillment(order: Order) -> bool:
    try:
        await asyncio.wait_for(
            asyncio.to_thread(celery_app.send_task, FULFILL_TASK, args=[str(order.id)]), timeout=5.0
        )
        return True
    except Exception:
        logger.exception("Could not enqueue fulfillment for order %s - dispatching inline instead", order.id)
        return False


async def run_fulfillment(db: AsyncSession, order: Order) -> None:
    """Shared by the webhook (inline mode) and the Celery task (async mode)."""
    # A failed dispatch (e.g. AliExpress API down) doesn't raise - it falls back
    # to a manual purchase, which shows up in the admin queue and email below.
    manual_items = await fulfill_paid_order(db, order)
    order.status = OrderStatus.processing
    await db.commit()

    try:
        await send_order_confirmation_email(db, order)
    except Exception:
        logger.exception("Failed to send order confirmation email for order %s", order.id)
    try:
        await send_admin_purchase_needed_email(order, manual_items)
    except Exception:
        logger.exception("Failed to send admin purchase-needed email for order %s", order.id)


async def _handle_payment_abandoned(db: AsyncSession, session: dict) -> None:
    order = await _get_order_by_session(db, session["id"])
    if not order or order.status != OrderStatus.pending:
        return

    for order_item in order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        if variant:
            variant.stock += order_item.quantity

    order.status = OrderStatus.cancelled
    await db.commit()
