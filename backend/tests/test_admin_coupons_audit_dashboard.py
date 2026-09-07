from decimal import Decimal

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
        ac.admin_user = admin_user  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


@pytest.mark.asyncio
async def test_coupon_crud_round_trip(client):
    create_resp = await client.post(
        "/api/v1/admin/coupons",
        json={"code": "welcome10", "discount_type": "percent", "discount_value": "10"},
    )
    assert create_resp.status_code == 201
    coupon = create_resp.json()
    assert coupon["code"] == "WELCOME10"  # normalized to uppercase

    duplicate_resp = await client.post(
        "/api/v1/admin/coupons",
        json={"code": "WELCOME10", "discount_type": "fixed", "discount_value": "5"},
    )
    assert duplicate_resp.status_code == 400

    update_resp = await client.patch(f"/api/v1/admin/coupons/{coupon['id']}", json={"is_active": False})
    assert update_resp.status_code == 200
    assert update_resp.json()["is_active"] is False

    list_resp = await client.get("/api/v1/admin/coupons")
    assert len(list_resp.json()) == 1

    delete_resp = await client.delete(f"/api/v1/admin/coupons/{coupon['id']}")
    assert delete_resp.status_code == 204

    list_after = await client.get("/api/v1/admin/coupons")
    assert list_after.json() == []


@pytest.mark.asyncio
async def test_mutations_are_recorded_in_audit_log(client):
    await client.post(
        "/api/v1/admin/coupons",
        json={"code": "AUDITME", "discount_type": "percent", "discount_value": "5"},
    )
    await client.put("/api/v1/admin/pricing-rules", json={"category_id": None, "margin_percent": "40"})

    logs_resp = await client.get("/api/v1/admin/audit-logs")
    assert logs_resp.status_code == 200
    actions = {log["action"] for log in logs_resp.json()}
    assert "coupon.create" in actions
    assert "pricing_rule.upsert" in actions
    assert all(log["admin_id"] == str(client.admin_user.id) for log in logs_resp.json())

    filtered_resp = await client.get("/api/v1/admin/audit-logs", params={"action": "coupon.create"})
    assert len(filtered_resp.json()) == 1


@pytest.mark.asyncio
async def test_dashboard_summary_aggregates_confirmed_orders_only(client):
    async with client.session_factory() as session:
        product = Product(external_id="dash-1", source=ProductSource.manual, title="Producto dashboard")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="dash-1-a", cost_price=Decimal("5"), sale_price=Decimal("20"), stock=100
        )
        session.add(variant)
        await session.flush()

        buyer = User(email="buyer-dash@test.com", hashed_password="x")
        session.add(buyer)
        await session.flush()

        address = {"full_name": "x", "phone": "x", "address_line1": "x", "city": "x", "state": "x", "postal_code": "x", "country": "x"}

        paid_order = Order(
            user_id=buyer.id, status=OrderStatus.processing, payment_method="stripe",
            shipping_address=address, total_amount=Decimal("40.00"),
        )
        session.add(paid_order)
        await session.flush()
        session.add(OrderItem(order_id=paid_order.id, variant_id=variant.id, quantity=2, unit_price=Decimal("20")))

        # A pending (never paid) order must NOT count toward revenue.
        pending_order = Order(
            user_id=buyer.id, status=OrderStatus.pending, payment_method="stripe",
            shipping_address=address, total_amount=Decimal("20.00"),
        )
        session.add(pending_order)
        await session.flush()
        session.add(OrderItem(order_id=pending_order.id, variant_id=variant.id, quantity=1, unit_price=Decimal("20")))

        await session.commit()

    resp = await client.get("/api/v1/admin/dashboard/summary", params={"days": 30})
    assert resp.status_code == 200
    body = resp.json()

    assert body["total_orders"] == 1  # only the processing one
    assert body["total_revenue"] == "40.00"
    assert body["average_order_value"] == "40.00"
    assert len(body["top_products"]) == 1
    assert body["top_products"][0]["units_sold"] == 2
    assert body["top_products"][0]["revenue"] == "40.00"
