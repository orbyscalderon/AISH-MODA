import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.product import ProductVariant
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
