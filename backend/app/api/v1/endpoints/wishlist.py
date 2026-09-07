import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.product import Product
from app.models.user import User
from app.models.wishlist import WishlistItem
from app.schemas.wishlist import WishlistAddOut, WishlistOut

router = APIRouter()


@router.get("", response_model=WishlistOut)
async def get_my_wishlist(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> WishlistOut:
    stmt = (
        select(Product)
        .join(WishlistItem, WishlistItem.product_id == Product.id)
        .options(selectinload(Product.variants))
        .where(WishlistItem.user_id == user.id)
    )
    products = (await db.scalars(stmt)).all()
    return WishlistOut(items=list(products))


@router.post("/{product_id}", response_model=WishlistAddOut, status_code=status.HTTP_201_CREATED)
async def add_to_wishlist(
    product_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> WishlistItem:
    product = await db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    existing = await db.scalar(
        select(WishlistItem).where(WishlistItem.user_id == user.id, WishlistItem.product_id == product_id)
    )
    if existing:
        return existing

    item = WishlistItem(user_id=user.id, product_id=product_id)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_from_wishlist(
    product_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> None:
    item = await db.scalar(
        select(WishlistItem).where(WishlistItem.user_id == user.id, WishlistItem.product_id == product_id)
    )
    if item:
        await db.delete(item)
        await db.commit()
