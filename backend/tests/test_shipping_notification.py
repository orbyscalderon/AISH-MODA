from decimal import Decimal
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin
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

    async with session_factory() as session:
        admin_user = User(email="admin-ship@test.com", hashed_password="x", is_admin=True, is_verified=True)
        session.add(admin_user)
        await session.commit()
        await session.refresh(admin_user)

    async def override_get_current_admin() -> User:
        return admin_user

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_admin] = override_get_current_admin

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


async def _seed_order(client, guest: bool = False) -> str:
    async with client.session_factory() as session:
        product = Product(external_id="ship-1", source=ProductSource.manual, title="Producto para envío")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="ship-1-a", cost_price=Decimal("5"), sale_price=Decimal("10"), stock=5
        )
        session.add(variant)
        await session.flush()

        address = {"full_name": "x", "phone": "x", "address_line1": "x", "city": "x", "state": "x", "postal_code": "x", "country": "x"}
        if guest:
            order = Order(
                user_id=None, guest_email="ship-guest@test.com", status=OrderStatus.processing,
                payment_method="stripe", shipping_address=address, total_amount=Decimal("10.00"),
            )
        else:
            buyer = User(email="ship-buyer@test.com", hashed_password="x")
            session.add(buyer)
            await session.flush()
            order = Order(
                user_id=buyer.id, status=OrderStatus.processing, payment_method="stripe",
                shipping_address=address, total_amount=Decimal("10.00"),
            )
        session.add(order)
        await session.commit()
        return str(order.id)


@pytest.mark.asyncio
async def test_marking_order_shipped_sends_notification_to_registered_user(client):
    order_id = await _seed_order(client, guest=False)

    with patch("app.api.v1.endpoints.admin.send_shipping_notification_email", return_value=None) as mock_send:
        resp = await client.patch(
            f"/api/v1/admin/orders/{order_id}", json={"status": "shipped", "tracking_number": "TRACK123"}
        )

    assert resp.status_code == 200
    mock_send.assert_called_once()


@pytest.mark.asyncio
async def test_marking_guest_order_shipped_also_sends_notification(client):
    order_id = await _seed_order(client, guest=True)

    with patch("app.api.v1.endpoints.admin.send_shipping_notification_email", return_value=None) as mock_send:
        resp = await client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "shipped"})

    assert resp.status_code == 200
    mock_send.assert_called_once()


@pytest.mark.asyncio
async def test_re_saving_an_already_shipped_order_without_tracking_change_does_not_re_notify(client):
    order_id = await _seed_order(client, guest=False)

    with patch("app.api.v1.endpoints.admin.send_shipping_notification_email", return_value=None) as mock_send:
        await client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "shipped", "tracking_number": "TRACK123"})
        assert mock_send.call_count == 1

        # Same status, same-ish update (e.g. admin just re-saves the form) - no new email.
        await client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "shipped"})
        assert mock_send.call_count == 1
