import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.models.category import Category, category_tree_options
from app.schemas.category import CategoryOut


@pytest.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session

    await engine.dispose()


@pytest.mark.asyncio
async def test_three_level_category_tree_serializes_without_lazy_load_error(db_session):
    root = Category(name="Moda Femenina", slug="moda-femenina")
    db_session.add(root)
    await db_session.flush()

    mid = Category(name="Vestidos", slug="moda-femenina-vestidos", parent_id=root.id)
    db_session.add(mid)
    await db_session.flush()

    leaf = Category(name="Vestidos de Noche", slug="moda-femenina-vestidos-vestidos-de-noche", parent_id=mid.id)
    db_session.add(leaf)
    await db_session.commit()

    stmt = select(Category).options(category_tree_options()).where(Category.parent_id.is_(None))
    result = await db_session.scalars(stmt)
    roots = list(result.all())

    # This is exactly what FastAPI's response_model does: recurse into `.children`
    # outside of any awaited query. Without eager-loading every level up front,
    # this raises MissingGreenlet for anything past the first level.
    serialized = [CategoryOut.model_validate(r) for r in roots]

    assert serialized[0].name == "Moda Femenina"
    assert serialized[0].children[0].name == "Vestidos"
    assert serialized[0].children[0].children[0].name == "Vestidos de Noche"
