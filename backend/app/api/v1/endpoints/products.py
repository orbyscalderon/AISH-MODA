import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.category import Category
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant
from app.models.review import Review
from app.models.user import User
from app.schemas.product import ProductOut
from app.schemas.review import ReviewIn, ReviewOut, ReviewSummaryOut

router = APIRouter()


async def _category_with_descendants(db: AsyncSession, category_id: uuid.UUID) -> set[uuid.UUID]:
    children_of: dict[uuid.UUID, list[uuid.UUID]] = {}
    for cat_id, parent_id in await db.execute(select(Category.id, Category.parent_id)):
        if parent_id:
            children_of.setdefault(parent_id, []).append(cat_id)
    ids = {category_id}
    pending = [category_id]
    while pending:
        for child in children_of.get(pending.pop(), []):
            if child not in ids:
                ids.add(child)
                pending.append(child)
    return ids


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
        # A parent category ("Vestidos") also shows everything in its
        # subcategories ("Vestidos de Noche", ...) - products are usually filed
        # under the most specific one.
        stmt = stmt.where(Product.category_id.in_(await _category_with_descendants(db, category_id)))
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


def _author_name(user: User) -> str:
    return user.full_name or "Cliente verificado"


def _to_review_out(review: Review, user: User) -> ReviewOut:
    return ReviewOut(
        id=review.id,
        product_id=review.product_id,
        user_id=review.user_id,
        author_name=_author_name(user),
        rating=review.rating,
        comment=review.comment,
        created_at=review.created_at,
    )


@router.get("/{product_id}/reviews", response_model=ReviewSummaryOut)
async def list_product_reviews(product_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> ReviewSummaryOut:
    stmt = (
        select(Review)
        .options(selectinload(Review.user))
        .where(Review.product_id == product_id)
        .order_by(Review.created_at.desc())
    )
    reviews = (await db.scalars(stmt)).all()

    avg_rating, count = (
        await db.execute(select(func.avg(Review.rating), func.count(Review.id)).where(Review.product_id == product_id))
    ).one()

    return ReviewSummaryOut(
        average_rating=round(float(avg_rating), 2) if avg_rating is not None else None,
        review_count=count,
        reviews=[_to_review_out(r, r.user) for r in reviews],
    )


@router.post("/{product_id}/reviews", response_model=ReviewOut, status_code=status.HTTP_201_CREATED)
async def create_product_review(
    product_id: uuid.UUID,
    payload: ReviewIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ReviewOut:
    product = await db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    existing = await db.scalar(select(Review).where(Review.product_id == product_id, Review.user_id == user.id))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Ya dejaste una reseña para este producto"
        )

    review = Review(product_id=product_id, user_id=user.id, rating=payload.rating, comment=payload.comment)
    db.add(review)
    await db.commit()
    await db.refresh(review)
    return _to_review_out(review, user)
