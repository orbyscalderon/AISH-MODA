import logging

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.session import get_db
from app.models.order import Order, OrderStatus
from app.models.product import Product, ProductVariant
from app.services.email import send_order_confirmation_email
from app.services.fulfillment import dispatch_order_item
from app.services.payments import verify_webhook_event

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/stripe", status_code=status.HTTP_200_OK)
async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)) -> dict[str, bool]:
    payload = await request.body()
    signature = request.headers.get("stripe-signature", "")

    try:
        event = verify_webhook_event(payload, signature)
    except (stripe.error.SignatureVerificationError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook signature") from exc

    if event["type"] == "checkout.session.completed":
        await _handle_payment_confirmed(db, event["data"]["object"])
    elif event["type"] == "checkout.session.expired":
        await _handle_payment_abandoned(db, event["data"]["object"])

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
    await db.commit()

    for order_item in order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        product = await db.get(Product, variant.product_id)
        # A failed dispatch here (e.g. AliExpress API down) shouldn't block the
        # customer's confirmation - dispatch_order_item already logs failures to
        # api_sync_logs and falls back to a manual-notification strategy instead
        # of raising, so this loop always completes.
        result = await dispatch_order_item(db, product, order, order_item.quantity)
        order_item.fulfillment_dispatched = result.succeeded

    order.status = OrderStatus.processing
    await db.commit()

    try:
        await send_order_confirmation_email(db, order)
    except Exception:
        logger.exception("Failed to send order confirmation email for order %s", order.id)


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
