from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.models.category import Category
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant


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
async def test_manual_product_and_variant_edits_persist(db_session):
    product = Product(
        external_id="manual-1",
        source=ProductSource.manual,
        title="Bolso de moda",
        status=ProductStatus.active,
    )
    db_session.add(product)
    await db_session.flush()

    variant = ProductVariant(
        product_id=product.id, sku="manual-1-black", cost_price=Decimal("20.00"), sale_price=Decimal("26.00"), stock=3
    )
    db_session.add(variant)
    await db_session.commit()

    # simulate what PATCH /admin/products/{id} does
    product.title = "Bolso de moda edición limitada"
    product.status = ProductStatus.inactive
    await db_session.commit()

    # simulate what PATCH /admin/products/{id}/variants/{id} does
    variant.sale_price = Decimal("29.99")
    variant.stock = 0
    await db_session.commit()

    refreshed = await db_session.get(Product, product.id)
    refreshed_variant = await db_session.get(ProductVariant, variant.id)
    assert refreshed.title == "Bolso de moda edición limitada"
    assert refreshed.status == ProductStatus.inactive
    assert refreshed_variant.sale_price == Decimal("29.99")
    assert refreshed_variant.stock == 0


@pytest.mark.asyncio
async def test_category_crud_round_trip(db_session):
    from app.services.catalog import slugify

    root = Category(name="Belleza", slug=slugify("Belleza"))
    db_session.add(root)
    await db_session.commit()

    # rename + reparent-safety: a category cannot become its own parent (checked in the endpoint,
    # exercised here at the data layer to confirm nothing about the schema itself blocks a normal rename)
    root.name = "Belleza y Cuidado Personal"
    await db_session.commit()

    child = Category(name="Maquillaje", slug=slugify("Maquillaje"), parent_id=root.id)
    db_session.add(child)
    await db_session.commit()

    roots = (await db_session.scalars(select(Category).where(Category.parent_id.is_(None)))).all()
    assert len(roots) == 1
    assert roots[0].name == "Belleza y Cuidado Personal"

    await db_session.delete(child)
    await db_session.commit()

    remaining = (await db_session.scalars(select(Category))).all()
    assert len(remaining) == 1
