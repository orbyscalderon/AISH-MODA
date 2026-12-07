import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_user, get_optional_verified_user
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.coupon import Coupon, CouponDiscountType
from app.models.product import Product, ProductSource, ProductVariant
from app.models.user import User


@pytest.fixture
async def client():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    test_user = User(email="buyer@test.com", hashed_password="x", is_verified=True)

    async def override_get_current_user() -> User:
        return test_user

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.dependency_overrides[get_optional_verified_user] = override_get_current_user

    async with session_factory() as session:
        session.add(test_user)
        await session.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


SHIPPING_ADDRESS = {
    "full_name": "Cliente Prueba", "phone": "5555555555", "address_line1": "Calle Falsa 123",
    "city": "Ciudad", "state": "Estado", "postal_code": "00000", "country": "MX",
}


def _fake_stripe_session(order_id, line_items, customer_email, discount_amount=None, **kwargs):
    return SimpleNamespace(id=f"cs_test_{order_id}", url=f"https://checkout.stripe.com/pay/cs_test_{order_id}")


async def _seed_variant(client, sale_price=Decimal("50.00"), stock=10) -> str:
    async with client.session_factory() as session:
        product = Product(external_id="ext-coupon-1", source=ProductSource.manual, title="Producto con cupón")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="ext-coupon-1-a", cost_price=Decimal("30"), sale_price=sale_price, stock=stock
        )
        session.add(variant)
        await session.commit()
        return str(variant.id)


async def _add_coupon(client, **kwargs) -> None:
    async with client.session_factory() as session:
        session.add(Coupon(**kwargs))
        await session.commit()


@pytest.mark.asyncio
async def test_percent_coupon_discounts_total_correctly(client):
    variant_id = await _seed_variant(client, sale_price=Decimal("50.00"))
    await _add_coupon(client, code="SAVE20", discount_type=CouponDiscountType.percent, discount_value=Decimal("20"))

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={
                "items": [{"variant_id": variant_id, "quantity": 1}],
                "shipping_address": SHIPPING_ADDRESS,
                "coupon_code": "save20",  # lowercase on purpose - should still match
            },
        )

    assert resp.status_code == 201
    body = resp.json()["order"]
    assert body["coupon_code"] == "SAVE20"
    assert body["discount_amount"] == "10.00"
    assert body["total_amount"] == "40.00"  # 50 - 20%


@pytest.mark.asyncio
async def test_fixed_coupon_never_discounts_below_zero(client):
    variant_id = await _seed_variant(client, sale_price=Decimal("5.00"))
    await _add_coupon(client, code="BIG50OFF", discount_type=CouponDiscountType.fixed, discount_value=Decimal("50.00"))

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={
                "items": [{"variant_id": variant_id, "quantity": 1}],
                "shipping_address": SHIPPING_ADDRESS,
                "coupon_code": "BIG50OFF",
            },
        )

    assert resp.status_code == 201
    body = resp.json()["order"]
    assert body["discount_amount"] == "5.00"  # clamped to the order total, not 50
    assert body["total_amount"] == "0.00"


@pytest.mark.asyncio
async def test_expired_coupon_rejected_and_stock_not_touched(client):
    variant_id = await _seed_variant(client, stock=3)
    await _add_coupon(
        client, code="OLDCODE", discount_type=CouponDiscountType.percent, discount_value=Decimal("10"),
        expires_at=datetime.now(timezone.utc) - timedelta(days=1),
    )

    resp = await client.post(
        "/api/v1/orders/checkout",
        json={
            "items": [{"variant_id": variant_id, "quantity": 1}],
            "shipping_address": SHIPPING_ADDRESS,
            "coupon_code": "OLDCODE",
        },
    )

    assert resp.status_code == 400
    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 3  # untouched - rolled back before any commit


@pytest.mark.asyncio
async def test_coupon_use_count_increments_only_on_successful_checkout(client):
    variant_id = await _seed_variant(client)
    await _add_coupon(
        client, code="ONEUSE", discount_type=CouponDiscountType.percent, discount_value=Decimal("10"), max_uses=1
    )

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        first = await client.post(
            "/api/v1/orders/checkout",
            json={
                "items": [{"variant_id": variant_id, "quantity": 1}],
                "shipping_address": SHIPPING_ADDRESS,
                "coupon_code": "ONEUSE",
            },
        )
    assert first.status_code == 201

    second = await client.post(
        "/api/v1/orders/checkout",
        json={
            "items": [{"variant_id": variant_id, "quantity": 1}],
            "shipping_address": SHIPPING_ADDRESS,
            "coupon_code": "ONEUSE",
        },
    )
    assert second.status_code == 400
    assert "límite" in second.json()["detail"]


@pytest.mark.asyncio
async def test_min_order_amount_enforced(client):
    variant_id = await _seed_variant(client, sale_price=Decimal("10.00"))
    await _add_coupon(
        client, code="MIN100", discount_type=CouponDiscountType.fixed, discount_value=Decimal("5"),
        min_order_amount=Decimal("100.00"),
    )

    resp = await client.post(
        "/api/v1/orders/checkout",
        json={
            "items": [{"variant_id": variant_id, "quantity": 1}],
            "shipping_address": SHIPPING_ADDRESS,
            "coupon_code": "MIN100",
        },
    )
    assert resp.status_code == 400
    assert "mínimo" in resp.json()["detail"]
