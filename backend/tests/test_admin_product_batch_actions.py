import uuid
from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.category import Category
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant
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


async def _make_product(session, suffix: str, status: ProductStatus = ProductStatus.active) -> Product:
    product = Product(
        external_id=f"batch-{suffix}",
        source=ProductSource.manual,
        title=f"Producto {suffix}",
        status=status,
    )
    session.add(product)
    await session.flush()
    variant = ProductVariant(
        product_id=product.id,
        sku=f"batch-{suffix}-sku",
        cost_price=Decimal("5.00"),
        sale_price=Decimal("10.00"),
        stock=5,
    )
    session.add(variant)
    await session.flush()
    return product


@pytest.mark.asyncio
async def test_batch_activate_updates_every_product(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "act-1", status=ProductStatus.inactive)
        p2 = await _make_product(session, "act-2", status=ProductStatus.inactive)
        await session.commit()
        ids = [str(p1.id), str(p2.id)]

    resp = await client.post(
        "/api/v1/admin/products/batch", json={"product_ids": ids, "action": "activate"}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert set(body["updated"]) == set(ids)
    assert body["not_found"] == []
    assert body["blocked"] == []

    for pid in ids:
        detail = await client.get(f"/api/v1/products/{pid}")
        assert detail.json()["status"] == "active"


@pytest.mark.asyncio
async def test_batch_deactivate_updates_every_product(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "deact-1", status=ProductStatus.active)
        p2 = await _make_product(session, "deact-2", status=ProductStatus.active)
        await session.commit()
        ids = [str(p1.id), str(p2.id)]

    resp = await client.post(
        "/api/v1/admin/products/batch", json={"product_ids": ids, "action": "deactivate"}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert set(body["updated"]) == set(ids)

    for pid in ids:
        detail = await client.get(f"/api/v1/products/{pid}")
        assert detail.json()["status"] == "inactive"


@pytest.mark.asyncio
async def test_batch_set_category_requires_category_id(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "cat-1")
        await session.commit()
        ids = [str(p1.id)]

    resp = await client.post(
        "/api/v1/admin/products/batch", json={"product_ids": ids, "action": "set_category"}
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_batch_set_category_updates_every_product(client):
    async with client.session_factory() as session:
        category = Category(name="Bolsos", slug="bolsos")
        session.add(category)
        await session.flush()
        p1 = await _make_product(session, "cat-2")
        p2 = await _make_product(session, "cat-3")
        await session.commit()
        ids = [str(p1.id), str(p2.id)]
        category_id = str(category.id)

    resp = await client.post(
        "/api/v1/admin/products/batch",
        json={"product_ids": ids, "action": "set_category", "category_id": category_id},
    )
    assert resp.status_code == 200
    assert set(resp.json()["updated"]) == set(ids)

    for pid in ids:
        detail = await client.get(f"/api/v1/products/{pid}")
        assert detail.json()["category_id"] == category_id


@pytest.mark.asyncio
async def test_batch_delete_removes_products_without_order_history(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "del-1")
        p2 = await _make_product(session, "del-2")
        await session.commit()
        ids = [str(p1.id), str(p2.id)]

    resp = await client.post("/api/v1/admin/products/batch", json={"product_ids": ids, "action": "delete"})
    assert resp.status_code == 200
    body = resp.json()
    assert set(body["updated"]) == set(ids)
    assert body["blocked"] == []

    for pid in ids:
        detail = await client.get(f"/api/v1/products/{pid}")
        assert detail.status_code == 404


@pytest.mark.asyncio
async def test_batch_delete_blocks_products_with_order_history(client):
    async with client.session_factory() as session:
        ordered_product = await _make_product(session, "ordered")
        clean_product = await _make_product(session, "clean")
        await session.flush()

        variant = (await session.scalars(
            select(ProductVariant).where(ProductVariant.product_id == ordered_product.id)
        )).first()

        buyer = User(email="buyer-batch@test.com", hashed_password="x")
        session.add(buyer)
        await session.flush()

        order = Order(
            user_id=buyer.id,
            status=OrderStatus.paid,
            payment_method="stripe",
            shipping_address={
                "full_name": "x", "phone": "x", "address_line1": "x", "city": "x",
                "state": "x", "postal_code": "x", "country": "x",
            },
            total_amount=Decimal("10.00"),
        )
        session.add(order)
        await session.flush()
        session.add(OrderItem(order_id=order.id, variant_id=variant.id, quantity=1, unit_price=Decimal("10.00")))
        await session.commit()

        ids = [str(ordered_product.id), str(clean_product.id)]

    resp = await client.post("/api/v1/admin/products/batch", json={"product_ids": ids, "action": "delete"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["blocked"] == [ids[0]]
    assert body["updated"] == [ids[1]]

    still_there = await client.get(f"/api/v1/products/{ids[0]}")
    assert still_there.status_code == 200  # blocked product survives

    gone = await client.get(f"/api/v1/products/{ids[1]}")
    assert gone.status_code == 404  # clean product was deleted


@pytest.mark.asyncio
async def test_batch_reports_missing_ids_without_failing_whole_batch(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "partial-1", status=ProductStatus.inactive)
        await session.commit()
        ids = [str(p1.id)]

    missing_id = str(uuid.uuid4())
    resp = await client.post(
        "/api/v1/admin/products/batch",
        json={"product_ids": ids + [missing_id], "action": "activate"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["updated"] == ids
    assert body["not_found"] == [missing_id]

    detail = await client.get(f"/api/v1/products/{ids[0]}")
    assert detail.json()["status"] == "active"


@pytest.mark.asyncio
async def test_batch_action_is_recorded_once_in_audit_log(client):
    async with client.session_factory() as session:
        p1 = await _make_product(session, "audit-1", status=ProductStatus.inactive)
        p2 = await _make_product(session, "audit-2", status=ProductStatus.inactive)
        await session.commit()
        ids = [str(p1.id), str(p2.id)]

    resp = await client.post(
        "/api/v1/admin/products/batch", json={"product_ids": ids, "action": "activate"}
    )
    assert resp.status_code == 200

    logs_resp = await client.get("/api/v1/admin/audit-logs", params={"action": "product.batch_activate"})
    logs = logs_resp.json()
    assert len(logs) == 1
    assert set(logs[0]["details"]["updated"]) == set(ids)


@pytest.mark.asyncio
async def test_batch_rejects_empty_id_list(client):
    resp = await client.post("/api/v1/admin/products/batch", json={"product_ids": [], "action": "activate"})
    assert resp.status_code == 400
