import uuid
from decimal import Decimal

import stripe
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user, get_current_verified_user
from app.db.session import get_db
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import ProductVariant
from app.models.user import User
from app.schemas.order import CheckoutIn, CheckoutOut, OrderOut
from app.services.payments import StripeNotConfigured, create_checkout_session, refund_payment_intent

router = APIRouter()


@router.post("/checkout", response_model=CheckoutOut, status_code=status.HTTP_201_CREATED)
async def checkout(
    payload: CheckoutIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_verified_user),
) -> CheckoutOut:
    """Reserves stock and creates a pending Order, then hands off to a Stripe
    Checkout Session for the actual charge. The order only moves to `paid` (and
    fulfillment only dispatches to suppliers) once Stripe confirms payment via
    the /webhooks/stripe endpoint - never here, so a customer who never pays
    never triggers a real supplier purchase.
    """
    if not payload.items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cart is empty")

    order = Order(
        user_id=user.id,
        status=OrderStatus.pending,
        payment_method="stripe",
        shipping_address=payload.shipping_address.model_dump(),
        total_amount=Decimal("0"),
    )
    total = Decimal("0")
    line_items: list[dict] = []

    # Lock variant rows in a stable order (sorted by id) so two concurrent
    # checkouts sharing a variant serialize instead of deadlocking each other,
    # and so stock/price are read consistently under concurrency (no oversell).
    sorted_items = sorted(payload.items, key=lambda i: str(i.variant_id))

    for item in sorted_items:
        stmt = (
            select(ProductVariant)
            .options(selectinload(ProductVariant.product))
            .where(ProductVariant.id == item.variant_id)
            .with_for_update()
        )
        variant = await db.scalar(stmt)
        if not variant or variant.stock < item.quantity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Variant {item.variant_id} is unavailable in the requested quantity",
            )
        unit_price = Decimal(str(variant.sale_price))
        total += unit_price * item.quantity
        order.items.append(OrderItem(variant_id=variant.id, quantity=item.quantity, unit_price=unit_price))
        variant.stock -= item.quantity

        descriptor = " / ".join(filter(None, [variant.product.title, variant.size, variant.color, variant.shade]))
        line_items.append({"title": descriptor, "unit_price": unit_price, "quantity": item.quantity})

    order.total_amount = total
    db.add(order)
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    try:
        session = create_checkout_session(order.id, line_items, customer_email=user.email)
    except StripeNotConfigured as exc:
        await _release_reserved_stock(db, order)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El cobro en línea no está configurado todavía (falta STRIPE_SECRET_KEY).",
        ) from exc
    except stripe.error.StripeError as exc:
        await _release_reserved_stock(db, order)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No se pudo iniciar el cobro con Stripe, intenta de nuevo.",
        ) from exc

    order.stripe_checkout_session_id = session.id
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    return CheckoutOut(order=order, checkout_url=session.url)


async def _release_reserved_stock(db: AsyncSession, order: Order) -> None:
    """Undoes the stock reservation made at the top of checkout() when the Stripe
    session can't be created - otherwise the customer gets an error but the units
    they "reserved" stay locked out of the catalog forever."""
    for order_item in order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        if variant:
            variant.stock += order_item.quantity
    order.status = OrderStatus.cancelled
    await db.commit()


@router.get("", response_model=list[OrderOut])
async def list_my_orders(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[Order]:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
    )
    result = await db.scalars(stmt)
    return list(result.all())


@router.get("/{order_id}", response_model=OrderOut)
async def get_order(
    order_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> Order:
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.post("/{order_id}/cancel", response_model=OrderOut)
async def cancel_order(
    order_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> Order:
    """Customer-initiated cancellation. `pending` (never actually charged - Stripe
    Checkout was never completed) just releases the reservation. `processing`
    (already paid, possibly already dispatched to a supplier) issues a real Stripe
    refund before releasing stock - orders already `shipped`/`delivered` can't be
    self-cancelled here, that needs a support/return flow this project doesn't have yet.
    """
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    if order.status not in (OrderStatus.pending, OrderStatus.paid, OrderStatus.processing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"No se puede cancelar un pedido en estado '{order.status.value}'.",
        )

    if order.status in (OrderStatus.paid, OrderStatus.processing) and order.stripe_payment_intent_id:
        try:
            refund_payment_intent(order.stripe_payment_intent_id)
        except StripeNotConfigured as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No se pudo procesar el reembolso automáticamente. Contacta a soporte.",
            ) from exc
        except stripe.error.StripeError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="El reembolso con Stripe falló, intenta de nuevo o contacta a soporte.",
            ) from exc

    for order_item in order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        if variant:
            variant.stock += order_item.quantity

    order.status = OrderStatus.cancelled
    await db.commit()
    await db.refresh(order, attribute_names=["items"])
    return order
