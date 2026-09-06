from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.connectors.schemas import NormalizedProduct, NormalizedVariant
from app.db.base_all import Base
from app.models.pricing_rule import PricingRule
from app.models.product import ProductSource
from app.services import catalog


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
async def test_upsert_product_creates_categories_and_prices_variants(db_session, monkeypatch):
    async def fake_convert(amount, from_currency, to_currency=None):
        return amount  # identity conversion so the test doesn't hit the real exchange-rate API

    monkeypatch.setattr(catalog, "convert", fake_convert)

    normalized = NormalizedProduct(
        external_id="1005001",
        source=ProductSource.aliexpress,
        title="Vestido de noche elegante",
        description="Vestido largo para eventos",
        brand="AbelinaModa",
        category_path=["Moda Femenina", "Vestidos", "Vestidos de Noche"],
        variants=[
            NormalizedVariant(sku="1005001-S-RED", size="S", color="red", cost_price=Decimal("10.00"), stock=5),
            NormalizedVariant(sku="1005001-M-RED", size="M", color="red", cost_price=Decimal("10.00"), stock=0),
        ],
    )

    product = await catalog.upsert_product(db_session, normalized)
    await db_session.commit()

    assert product.title == "Vestido de noche elegante"
    await db_session.refresh(product, attribute_names=["category", "variants"])
    assert product.category is not None
    assert product.category.slug == "moda-femenina-vestidos-vestidos-de-noche"

    assert len(product.variants) == 2
    in_stock = next(v for v in product.variants if v.sku == "1005001-S-RED")
    # default margin (30%) with no shipping/tax configured in Settings test env
    assert in_stock.sale_price == Decimal("13.00")
    assert in_stock.stock == 5


@pytest.mark.asyncio
async def test_upsert_product_applies_category_pricing_rule_override(db_session, monkeypatch):
    async def fake_convert(amount, from_currency, to_currency=None):
        return amount

    monkeypatch.setattr(catalog, "convert", fake_convert)

    normalized = NormalizedProduct(
        external_id="2002002",
        source=ProductSource.amazon,
        title="Labial mate larga duración",
        category_path=["Belleza", "Maquillaje", "Labiales"],
        variants=[NormalizedVariant(sku="2002002-RED", cost_price=Decimal("5.00"), stock=10)],
    )

    product = await catalog.upsert_product(db_session, normalized)
    await db_session.flush()

    db_session.add(PricingRule(category_id=product.category_id, margin_percent=Decimal("50.00")))
    await db_session.commit()

    # re-importing the same product should now price against the category-specific 50% margin
    product_again = await catalog.upsert_product(db_session, normalized)
    await db_session.commit()
    await db_session.refresh(product_again, attribute_names=["variants"])

    updated_variant = next(v for v in product_again.variants if v.sku == "2002002-RED")
    assert updated_variant.sale_price == Decimal("7.50")
