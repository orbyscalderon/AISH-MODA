from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import Product, ProductSource, ProductVariant
from app.models.user import User
from app.services.fulfillment import FulfillmentResult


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
        admin_user = User(email="admin@test.com", hashed_password="x", is_admin=True, is_verified=True)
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


@pytest.mark.asyncio
async def test_create_manual_product_with_variants(client):
    resp = await client.post(
        "/api/v1/admin/products",
        json={
            "title": "Bufanda tejida a mano",
            "description": "Hecha con lana local",
            "brand": "Abelina Artesanal",
            "variants": [
                {"sku": "bufanda-1-roja", "color": "Roja", "cost_price": "8.00", "sale_price": "20.00", "stock": 5},
                {"sku": "bufanda-1-azul", "color": "Azul", "cost_price": "8.00", "sale_price": "20.00", "stock": 3},
            ],
        },
    )

    assert resp.status_code == 201
    body = resp.json()
    assert body["source"] == "manual"
    assert body["external_id"].startswith("manual-")
    assert len(body["variants"]) == 2
    assert body["variants"][0]["sale_price"] == "20.00"


@pytest.mark.asyncio
async def test_create_manual_product_rejects_duplicate_sku(client):
    payload = {
        "title": "Producto A",
        "variants": [{"sku": "dup-sku-1", "cost_price": "1", "sale_price": "2", "stock": 1}],
    }
    first = await client.post("/api/v1/admin/products", json=payload)
    assert first.status_code == 201

    second = await client.post(
        "/api/v1/admin/products",
        json={"title": "Producto B", "variants": [{"sku": "dup-sku-1", "cost_price": "1", "sale_price": "2", "stock": 1}]},
    )
    assert second.status_code == 400


@pytest.mark.asyncio
async def test_retry_fulfillment_only_touches_undispatched_items(client):
    async with client.session_factory() as session:
        product = Product(external_id="retry-1", source=ProductSource.manual, title="Producto retry")
        session.add(product)
        await session.flush()
        v1 = ProductVariant(product_id=product.id, sku="retry-1-a", cost_price=Decimal("5"), sale_price=Decimal("8"), stock=10)
        v2 = ProductVariant(product_id=product.id, sku="retry-1-b", cost_price=Decimal("5"), sale_price=Decimal("8"), stock=10)
        session.add_all([v1, v2])
        await session.flush()

        owner = User(email="owner@test.com", hashed_password="x")
        session.add(owner)
        await session.flush()

        order = Order(
            user_id=owner.id, status=OrderStatus.processing, payment_method="stripe",
            shipping_address={"full_name": "x", "phone": "x", "address_line1": "x", "city": "x",
                               "state": "x", "postal_code": "x", "country": "x"},
            total_amount=Decimal("16.00"),
        )
        session.add(order)
        await session.flush()

        item_ok = OrderItem(order_id=order.id, variant_id=v1.id, quantity=1, unit_price=Decimal("8"), fulfillment_dispatched=True)
        item_failed = OrderItem(order_id=order.id, variant_id=v2.id, quantity=1, unit_price=Decimal("8"), fulfillment_dispatched=False)
        session.add_all([item_ok, item_failed])
        await session.commit()
        order_id, ok_item_id, failed_item_id = str(order.id), str(item_ok.id), str(item_failed.id)

    fake_result = FulfillmentResult("manual_notification", "handled", succeeded=True)
    with patch("app.api.v1.endpoints.admin.dispatch_order_item", new=AsyncMock(return_value=fake_result)) as mock_dispatch:
        resp = await client.post(f"/api/v1/admin/orders/{order_id}/retry-fulfillment")

    assert resp.status_code == 200
    mock_dispatch.assert_called_once()  # only the failed item, not the already-dispatched one

    items_by_id = {item["id"]: item for item in resp.json()["items"]}
    assert items_by_id[ok_item_id]["fulfillment_dispatched"] is True
    assert items_by_id[failed_item_id]["fulfillment_dispatched"] is True  # now fixed


@pytest.mark.asyncio
async def test_retry_fulfillment_rejects_when_nothing_pending(client):
    async with client.session_factory() as session:
        product = Product(external_id="retry-2", source=ProductSource.manual, title="Producto retry 2")
        session.add(product)
        await session.flush()
        variant = ProductVariant(product_id=product.id, sku="retry-2-a", cost_price=Decimal("5"), sale_price=Decimal("8"), stock=10)
        session.add(variant)
        await session.flush()

        owner = User(email="owner2@test.com", hashed_password="x")
        session.add(owner)
        await session.flush()

        order = Order(
            user_id=owner.id, status=OrderStatus.processing, payment_method="stripe",
            shipping_address={"full_name": "x", "phone": "x", "address_line1": "x", "city": "x",
                               "state": "x", "postal_code": "x", "country": "x"},
            total_amount=Decimal("8.00"),
        )
        session.add(order)
        await session.flush()
        session.add(OrderItem(order_id=order.id, variant_id=variant.id, quantity=1, unit_price=Decimal("8"), fulfillment_dispatched=True))
        await session.commit()
        order_id = str(order.id)

    resp = await client.post(f"/api/v1/admin/orders/{order_id}/retry-fulfillment")
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_trigger_sync_returns_503_when_broker_unreachable(client):
    # No Redis running in this test environment - send_task should fail to connect,
    # and the endpoint must turn that into a clean 503 rather than a raw 500.
    resp = await client.post("/api/v1/admin/sync/stock")
    assert resp.status_code == 503
