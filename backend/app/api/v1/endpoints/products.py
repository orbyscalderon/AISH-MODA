import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.session import get_db
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant
from app.schemas.product import ProductOut

router = APIRouter()


@router.get("", response_model=list[ProductOut])
async def list_products(
    db: AsyncSession = Depends(get_db),
    q: str | None = None,
    category_id: uuid.UUID | None = None,
    brand: str | None = None,
    size: str | None = None,
    color: str | None = None,
    source: ProductSource | None = None,
    min_price: Decimal | None = None,
    max_price: Decimal | None = None,
    page: int = 1,
    page_size: int = 24,
) -> list[Product]:
    stmt = (
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.status == ProductStatus.active)
        .distinct()
    )

    if q:
        stmt = stmt.where(Product.title.ilike(f"%{q}%"))
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if brand:
        stmt = stmt.where(Product.brand.ilike(brand))
    if source:
        stmt = stmt.where(Product.source == source)
    if size or color or min_price is not None or max_price is not None:
        stmt = stmt.join(ProductVariant)
        if size:
            stmt = stmt.where(ProductVariant.size == size)
        if color:
            stmt = stmt.where(ProductVariant.color == color)
        if min_price is not None:
            stmt = stmt.where(ProductVariant.sale_price >= min_price)
        if max_price is not None:
            stmt = stmt.where(ProductVariant.sale_price <= max_price)

    stmt = stmt.offset((page - 1) * page_size).limit(page_size)
    result = await db.scalars(stmt)
    return list(result.all())


@router.get("/{product_id}", response_model=ProductOut)
async def get_product(product_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> Product:
    stmt = select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    product = await db.scalar(stmt)
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return product
