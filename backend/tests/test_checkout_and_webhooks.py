import uuid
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
from app.models.order import Order, OrderStatus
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
        ac.test_user = test_user  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


async def _seed_product(client, source=ProductSource.manual, stock=5) -> tuple[str, str]:
    async with client.session_factory() as session:
        product = Product(external_id="ext-checkout-1", source=source, title="Vestido de prueba")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id,
            sku="ext-checkout-1-m",
            size="M",
            cost_price=Decimal("10"),
            sale_price=Decimal("15.00"),
            stock=stock,
        )
        session.add(variant)
        await session.commit()
        return str(product.id), str(variant.id)


SHIPPING_ADDRESS = {
    "full_name": "Cliente Prueba",
    "phone": "5555555555",
    "address_line1": "Calle Falsa 123",
    "city": "Ciudad",
    "state": "Estado",
    "postal_code": "00000",
    "country": "MX",
}


def _fake_stripe_session(order_id, line_items, customer_email, discount_amount=None, **kwargs):
    return SimpleNamespace(id=f"cs_test_{order_id}", url=f"https://checkout.stripe.com/pay/cs_test_{order_id}")


@pytest.mark.asyncio
async def test_checkout_creates_order_and_reserves_stock(client):
    _, variant_id = await _seed_product(client, stock=5)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={"items": [{"variant_id": variant_id, "quantity": 2}], "shipping_address": SHIPPING_ADDRESS},
        )

    assert resp.status_code == 201
    body = resp.json()
    assert body["checkout_url"].startswith("https://checkout.stripe.com/")
    assert body["order"]["status"] == "pending"
    assert body["order"]["total_amount"] == "30.00"
    assert body["order"]["payment_method"] == "stripe"

    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 3  # 5 - 2 reserved


@pytest.mark.asyncio
async def test_checkout_releases_reserved_stock_when_stripe_session_creation_fails(client):
    from app.services.payments import StripeNotConfigured

    _, variant_id = await _seed_product(client, stock=5)

    with patch(
        "app.api.v1.endpoints.orders.create_checkout_session",
        side_effect=StripeNotConfigured("no key configured"),
    ):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={"items": [{"variant_id": variant_id, "quantity": 2}], "shipping_address": SHIPPING_ADDRESS},
        )

    assert resp.status_code == 503
    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        # Reservation must be undone, not left dangling - a failed checkout
        # shouldn't permanently lock inventory the customer never actually bought.
        assert variant.stock == 5


@pytest.mark.asyncio
async def test_checkout_rejects_insufficient_stock_without_touching_it(client):
    _, variant_id = await _seed_product(client, stock=1)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={"items": [{"variant_id": variant_id, "quantity": 5}], "shipping_address": SHIPPING_ADDRESS},
        )

    assert resp.status_code == 409
    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 1  # untouched


@pytest.mark.asyncio
async def test_stripe_webhook_confirms_payment_and_dispatches_fulfillment(client):
    _, variant_id = await _seed_product(client, source=ProductSource.manual, stock=5)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        checkout_resp = await client.post(
            "/api/v1/orders/checkout",
            json={"items": [{"variant_id": variant_id, "quantity": 1}], "shipping_address": SHIPPING_ADDRESS},
        )
    order_id = checkout_resp.json()["order"]["id"]
    session_id = f"cs_test_{order_id}"

    fake_event = {
        "type": "checkout.session.completed",
        "data": {"object": {"id": session_id}},
    }

    with patch("app.api.webhooks.verify_webhook_event", return_value=fake_event), patch(
        "app.api.webhooks.send_order_confirmation_email", return_value=None
    ):
        webhook_resp = await client.post(
            "/webhooks/stripe", content=b"{}", headers={"stripe-signature": "t=1,v1=fake"}
        )

    assert webhook_resp.status_code == 200

    async with client.session_factory() as session:
        order = await session.get(Order, uuid.UUID(order_id))
        assert order.status == OrderStatus.processing  # paid -> dispatched -> processing


@pytest.mark.asyncio
async def test_stripe_webhook_expired_session_restores_stock_and_cancels_order(client):
    _, variant_id = await _seed_product(client, stock=5)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        checkout_resp = await client.post(
            "/api/v1/orders/checkout",
            json={"items": [{"variant_id": variant_id, "quantity": 2}], "shipping_address": SHIPPING_ADDRESS},
        )
    order_id = checkout_resp.json()["order"]["id"]
    session_id = f"cs_test_{order_id}"

    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 3  # reserved at checkout

    fake_event = {"type": "checkout.session.expired", "data": {"object": {"id": session_id}}}

    with patch("app.api.webhooks.verify_webhook_event", return_value=fake_event):
        webhook_resp = await client.post(
            "/webhooks/stripe", content=b"{}", headers={"stripe-signature": "t=1,v1=fake"}
        )

    assert webhook_resp.status_code == 200

    async with client.session_factory() as session:
        order = await session.get(Order, uuid.UUID(order_id))
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert order.status == OrderStatus.cancelled
        assert variant.stock == 5  # restored
