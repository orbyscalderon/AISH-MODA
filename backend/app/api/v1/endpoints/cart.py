import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.cart import Cart, CartItem
from app.models.product import ProductVariant
from app.models.user import User
from app.schemas.order import CartItemIn

router = APIRouter()


class CartLineOut(BaseModel):
    variant_id: uuid.UUID
    sku: str
    unit_price: Decimal
    quantity: int
    available_stock: int
    subtotal: Decimal


class CartSummaryOut(BaseModel):
    lines: list[CartLineOut]
    total: Decimal


@router.post("/validate", response_model=CartSummaryOut)
async def validate_cart(items: list[CartItemIn], db: AsyncSession = Depends(get_db)) -> CartSummaryOut:
    """Re-prices a client-held cart against current DB stock/price before checkout."""
    lines: list[CartLineOut] = []
    total = Decimal("0")

    for item in items:
        variant = await db.get(ProductVariant, item.variant_id)
        if not variant:
            continue
        quantity = min(item.quantity, variant.stock) if variant.stock else 0
        subtotal = Decimal(str(variant.sale_price)) * quantity
        total += subtotal
        lines.append(
            CartLineOut(
                variant_id=variant.id,
                sku=variant.sku,
                unit_price=Decimal(str(variant.sale_price)),
                quantity=quantity,
                available_stock=variant.stock,
                subtotal=subtotal,
            )
        )

    return CartSummaryOut(lines=lines, total=total)


class ServerCartItemOut(BaseModel):
    variant_id: uuid.UUID
    sku: str
    title: str
    size: str | None
    color: str | None
    shade: str | None
    sale_price: Decimal
    quantity: int
    image_url: str | None


class ServerCartOut(BaseModel):
    items: list[ServerCartItemOut]
    updated_at: datetime | None


def _cart_load_options():
    return selectinload(Cart.items).selectinload(CartItem.variant).selectinload(ProductVariant.product)


def _serialize_cart(cart: Cart | None) -> ServerCartOut:
    if not cart:
        return ServerCartOut(items=[], updated_at=None)
    return ServerCartOut(
        items=[
            ServerCartItemOut(
                variant_id=ci.variant_id,
                sku=ci.variant.sku,
                title=ci.variant.product.title,
                size=ci.variant.size,
                color=ci.variant.color,
                shade=ci.variant.shade,
                sale_price=ci.variant.sale_price,
                quantity=ci.quantity,
                image_url=ci.variant.image_url,
            )
            for ci in cart.items
        ],
        updated_at=cart.updated_at,
    )


@router.get("", response_model=ServerCartOut)
async def get_my_cart(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ServerCartOut:
    """The persisted, cross-device copy of the cart - the actual source of truth
    while shopping is still the frontend's localStorage cart; this exists so a
    logged-in customer's cart follows them to another device, and so abandoned
    carts have something server-side for the reminder-email task to read."""
    stmt = select(Cart).options(_cart_load_options()).where(Cart.user_id == user.id)
    cart = await db.scalar(stmt)
    return _serialize_cart(cart)


@router.put("", response_model=ServerCartOut)
async def sync_my_cart(
    items: list[CartItemIn], db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> ServerCartOut:
    """Wholesale replace - the frontend calls this with its current full cart
    state whenever it changes (while logged in), rather than incremental add/
    remove calls. Resets reminder_sent_at so a cart that changes again after a
    reminder was sent is eligible for a fresh one later."""
    cart = await db.scalar(select(Cart).options(selectinload(Cart.items)).where(Cart.user_id == user.id))
    if not cart:
        cart = Cart(user_id=user.id)
        db.add(cart)
        await db.flush()
    else:
        for existing_item in list(cart.items):
            await db.delete(existing_item)
        await db.flush()

    for item in items:
        db.add(CartItem(cart_id=cart.id, variant_id=item.variant_id, quantity=item.quantity))

    cart.reminder_sent_at = None
    await db.commit()

    # populate_existing=True forces a fresh reload of `items` here - without it,
    # SQLAlchemy sees `cart` (same identity, already in the session) as having
    # already-loaded `.items` from the query above and skips re-running the
    # selectinload, returning the stale in-memory list that still references the
    # CartItem rows just deleted (which then blow up on lazy-load when serialized).
    stmt = select(Cart).options(_cart_load_options()).where(Cart.id == cart.id).execution_options(populate_existing=True)
    cart = await db.scalar(stmt)
    return _serialize_cart(cart)
