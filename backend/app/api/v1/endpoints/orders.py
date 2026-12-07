import logging
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import stripe
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user, get_current_verified_user, get_optional_verified_user
from app.db.session import get_db
from app.models.coupon import Coupon, CouponDiscountType
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import ProductVariant
from app.models.user import User
from app.schemas.order import CheckoutIn, CheckoutOut, OrderOut, ReturnRequestIn
from app.services.email import send_admin_return_request_email
from app.services.payments import StripeNotConfigured, create_checkout_session, refund_payment_intent

router = APIRouter()
logger = logging.getLogger(__name__)

# How long after delivery (or shipping, if never marked delivered) a customer can
# still ask for a return - matches the policy page in the storefront.
RETURN_WINDOW = timedelta(days=30)


@router.post("/checkout", response_model=CheckoutOut, status_code=status.HTTP_201_CREATED)
async def checkout(
    payload: CheckoutIn,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_verified_user),
) -> CheckoutOut:
    """Reserves stock and creates a pending Order, then hands off to a Stripe
    Checkout Session for the actual charge. The order only moves to `paid` (and
    fulfillment only dispatches to suppliers) once Stripe confirms payment via
    the /webhooks/stripe endpoint - never here, so a customer who never pays
    never triggers a real supplier purchase.

    Works for both a logged-in (verified) customer and a guest - guests skip
    the email-verification requirement entirely (there's no account to verify)
    but must supply `guest_email`, which Stripe treats the same way as a
    registered customer's email for receipts/the payment page.
    """
    if not payload.items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cart is empty")

    if not user and not payload.guest_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="guest_email es obligatorio para comprar sin iniciar sesión.",
        )

    order = Order(
        user_id=user.id if user else None,
        guest_email=None if user else payload.guest_email,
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

    coupon: Coupon | None = None
    discount_amount = Decimal("0")
    if payload.coupon_code:
        coupon, discount_amount = await _validate_coupon(db, payload.coupon_code, total)
        order.coupon_code = coupon.code
        order.discount_amount = discount_amount

    order.total_amount = total - discount_amount
    db.add(order)
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    customer_email = user.email if user else payload.guest_email
    try:
        session = create_checkout_session(
            order.id,
            line_items,
            customer_email=customer_email,
            discount_amount=discount_amount,
            shipping_address=order.shipping_address,
        )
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
    if coupon:
        # Only counted once the Stripe session actually got created - a failed
        # attempt above already released the stock and shouldn't burn a coupon use too.
        coupon.used_count += 1
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    return CheckoutOut(order=order, checkout_url=session.url)


async def _validate_coupon(db: AsyncSession, code: str, order_total: Decimal) -> tuple[Coupon, Decimal]:
    coupon = await db.scalar(select(Coupon).where(Coupon.code == code.strip().upper()))
    if not coupon or not coupon.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cupón inválido")
    if coupon.expires_at:
        expires_at = coupon.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="El cupón ha expirado")
    if coupon.max_uses is not None and coupon.used_count >= coupon.max_uses:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="El cupón ya alcanzó su límite de usos")
    if coupon.min_order_amount and order_total < Decimal(str(coupon.min_order_amount)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Este cupón requiere un pedido mínimo de {coupon.min_order_amount}",
        )

    if coupon.discount_type == CouponDiscountType.percent:
        discount = (order_total * Decimal(str(coupon.discount_value)) / Decimal("100")).quantize(Decimal("0.01"))
    else:
        discount = Decimal(str(coupon.discount_value))

    return coupon, min(discount, order_total)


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


@router.get("/guest/{order_id}", response_model=OrderOut)
async def get_guest_order(order_id: uuid.UUID, email: str, db: AsyncSession = Depends(get_db)) -> Order:
    """No auth - a guest proves ownership by knowing both the order id (a UUID,
    not guessable) and the email they checked out with, so this can't be used
    to enumerate other people's orders by id alone. Registered before
    `/{order_id}` so "guest" isn't swallowed as an attempted UUID there."""
    stmt = select(Order).options(selectinload(Order.items)).where(
        Order.id == order_id, Order.guest_email == email, Order.user_id.is_(None)
    )
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.get("/{order_id}", response_model=OrderOut)
async def get_order(
    order_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> Order:
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.post("/guest/{order_id}/cancel", response_model=OrderOut)
async def cancel_guest_order(order_id: uuid.UUID, email: str, db: AsyncSession = Depends(get_db)) -> Order:
    """Same rules as the logged-in cancellation; ownership is proven the same way
    as GET /guest/{order_id} (unguessable order id + the checkout email)."""
    order = await db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id, Order.guest_email == email, Order.user_id.is_(None))
    )
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return await _cancel(db, order)


@router.post("/guest/{order_id}/return-request", response_model=OrderOut)
async def request_guest_return(
    order_id: uuid.UUID, email: str, payload: ReturnRequestIn, db: AsyncSession = Depends(get_db)
) -> Order:
    order = await db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id, Order.guest_email == email, Order.user_id.is_(None))
    )
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return await _request_return(db, order, payload.reason)


@router.post("/{order_id}/cancel", response_model=OrderOut)
async def cancel_order(
    order_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> Order:
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return await _cancel(db, order)


@router.post("/{order_id}/return-request", response_model=OrderOut)
async def request_return(
    order_id: uuid.UUID,
    payload: ReturnRequestIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return await _request_return(db, order, payload.reason)


async def _cancel(db: AsyncSession, order: Order) -> Order:
    """Customer-initiated cancellation. `pending` (never actually charged - Stripe
    Checkout was never completed) just releases the reservation. `paid`/`processing`
    issues a real Stripe refund before releasing stock - orders already
    `shipped`/`delivered` go through a return request instead.
    """
    if order.status not in (OrderStatus.pending, OrderStatus.paid, OrderStatus.processing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"No se puede cancelar un pedido en estado '{order.status.value}'.",
        )
    if any(item.purchased_at for item in order.items):
        # Already bought from the supplier - cancelling now would lose that money.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tu pedido ya fue comprado al proveedor y no se puede cancelar. "
            "Podrás solicitar una devolución cuando lo recibas.",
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
        order.refunded_amount = Decimal(str(order.total_amount)) + Decimal(str(order.tax_amount or 0))

    for order_item in order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        if variant:
            variant.stock += order_item.quantity

    order.status = OrderStatus.cancelled
    await db.commit()
    await db.refresh(order, attribute_names=["items"])
    return order


async def _request_return(db: AsyncSession, order: Order, reason: str) -> Order:
    if order.status not in (OrderStatus.shipped, OrderStatus.delivered):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo se puede solicitar la devolución de un pedido enviado o entregado.",
        )
    if order.return_requested_at:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya solicitaste la devolución de este pedido.")

    reference = order.delivered_at or order.shipped_at
    if reference:
        if reference.tzinfo is None:
            reference = reference.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - reference > RETURN_WINDOW:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El plazo de 30 días para solicitar una devolución ya venció.",
            )

    order.return_requested_at = datetime.now(timezone.utc)
    order.return_reason = reason.strip()
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    try:
        await send_admin_return_request_email(order, order.return_reason)
    except Exception:
        logger.exception("Failed to send return request email for order %s", order.id)
    return order
