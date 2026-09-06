from decimal import Decimal
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_user
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.order import Order, OrderItem, OrderStatus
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


SHIPPING_ADDRESS = {
    "full_name": "Cliente Prueba", "phone": "5555555555", "address_line1": "Calle Falsa 123",
    "city": "Ciudad", "state": "Estado", "postal_code": "00000", "country": "MX",
}


async def _seed_order(client, status: OrderStatus, with_payment_intent: bool = False) -> tuple[str, str]:
    async with client.session_factory() as session:
        product = Product(external_id="ext-cancel-1", source=ProductSource.manual, title="Producto de prueba")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="ext-cancel-1-m", cost_price=Decimal("10"), sale_price=Decimal("15"), stock=3
        )
        session.add(variant)
        await session.flush()

        order = Order(
            user_id=client.test_user.id,
            status=status,
            payment_method="stripe",
            shipping_address=SHIPPING_ADDRESS,
            total_amount=Decimal("15.00"),
            stripe_payment_intent_id="pi_test_123" if with_payment_intent else None,
        )
        session.add(order)
        await session.flush()
        session.add(OrderItem(order_id=order.id, variant_id=variant.id, quantity=1, unit_price=Decimal("15")))
        await session.commit()
        return str(order.id), str(variant.id)


@pytest.mark.asyncio
async def test_cancel_pending_order_restores_stock_without_refund_call(client):
    order_id, variant_id = await _seed_order(client, OrderStatus.pending)

    with patch("app.api.v1.endpoints.orders.refund_payment_intent") as mock_refund:
        resp = await client.post(f"/api/v1/orders/{order_id}/cancel")

    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"
    mock_refund.assert_not_called()

    async with client.session_factory() as session:
        import uuid

        variant = await session.get(ProductVariant, uuid.UUID(variant_id))
        assert variant.stock == 4  # 3 + 1 restored


@pytest.mark.asyncio
async def test_cancel_paid_order_issues_stripe_refund(client):
    order_id, variant_id = await _seed_order(client, OrderStatus.processing, with_payment_intent=True)

    with patch("app.api.v1.endpoints.orders.refund_payment_intent") as mock_refund:
        resp = await client.post(f"/api/v1/orders/{order_id}/cancel")

    assert resp.status_code == 200
    mock_refund.assert_called_once_with("pi_test_123")


@pytest.mark.asyncio
async def test_cannot_cancel_shipped_order(client):
    order_id, _ = await _seed_order(client, OrderStatus.shipped)

    resp = await client.post(f"/api/v1/orders/{order_id}/cancel")
    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_refund_failure_does_not_cancel_the_order(client):
    import stripe

    order_id, _ = await _seed_order(client, OrderStatus.processing, with_payment_intent=True)

    with patch(
        "app.api.v1.endpoints.orders.refund_payment_intent",
        side_effect=stripe.error.StripeError("refund failed"),
    ):
        resp = await client.post(f"/api/v1/orders/{order_id}/cancel")

    assert resp.status_code == 502

    async with client.session_factory() as session:
        import uuid

        order = await session.get(Order, uuid.UUID(order_id))
        assert order.status == OrderStatus.processing  # untouched - not silently cancelled
