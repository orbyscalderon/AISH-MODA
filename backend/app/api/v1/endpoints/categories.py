from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.category import Category, category_tree_options
from app.schemas.category import CategoryOut

router = APIRouter()


@router.get("", response_model=list[CategoryOut])
async def list_categories(db: AsyncSession = Depends(get_db)) -> list[Category]:
    stmt = select(Category).options(category_tree_options()).where(Category.parent_id.is_(None))
    result = await db.scalars(stmt)
    return list(result.all())
