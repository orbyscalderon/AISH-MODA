from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.product import Product, ProductSource, ProductVariant

SHIPPING_ADDRESS = {
    "full_name": "Invitado Prueba", "phone": "5555555555", "address_line1": "Calle Falsa 123",
    "city": "Ciudad", "state": "Estado", "postal_code": "00000", "country": "MX",
}


@pytest.fixture
async def client():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


def _fake_stripe_session(order_id, line_items, customer_email, discount_amount=None, **kwargs):
    return SimpleNamespace(id=f"cs_test_{order_id}", url=f"https://checkout.stripe.com/pay/cs_test_{order_id}")


async def _seed_variant(client) -> str:
    async with client.session_factory() as session:
        product = Product(external_id="guest-1", source=ProductSource.manual, title="Producto para invitado")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="guest-1-a", cost_price=Decimal("10"), sale_price=Decimal("25"), stock=5
        )
        session.add(variant)
        await session.commit()
        return str(variant.id)


@pytest.mark.asyncio
async def test_guest_checkout_without_token_requires_guest_email(client):
    variant_id = await _seed_variant(client)

    resp = await client.post(
        "/api/v1/orders/checkout",
        json={"items": [{"variant_id": variant_id, "quantity": 1}], "shipping_address": SHIPPING_ADDRESS},
    )
    assert resp.status_code == 400
    assert "guest_email" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_guest_checkout_succeeds_with_email_and_reserves_stock(client):
    variant_id = await _seed_variant(client)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        resp = await client.post(
            "/api/v1/orders/checkout",
            json={
                "items": [{"variant_id": variant_id, "quantity": 1}],
                "shipping_address": SHIPPING_ADDRESS,
                "guest_email": "guest@example.com",
            },
        )

    assert resp.status_code == 201
    order = resp.json()["order"]
    assert order["user_id"] is None
    assert order["guest_email"] == "guest@example.com"

    import uuid

    async with client.session_factory() as session:
        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 4


@pytest.mark.asyncio
async def test_guest_can_look_up_their_order_by_id_and_email_only(client):
    variant_id = await _seed_variant(client)

    with patch("app.api.v1.endpoints.orders.create_checkout_session", side_effect=_fake_stripe_session):
        checkout_resp = await client.post(
            "/api/v1/orders/checkout",
            json={
                "items": [{"variant_id": variant_id, "quantity": 1}],
                "shipping_address": SHIPPING_ADDRESS,
                "guest_email": "guest@example.com",
            },
        )
    order_id = checkout_resp.json()["order"]["id"]

    ok_resp = await client.get(f"/api/v1/orders/guest/{order_id}", params={"email": "guest@example.com"})
    assert ok_resp.status_code == 200

    wrong_email_resp = await client.get(f"/api/v1/orders/guest/{order_id}", params={"email": "someone-else@example.com"})
    assert wrong_email_resp.status_code == 404
