from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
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
        admin_user = User(email="admin@test.com", hashed_password="x", is_admin=True)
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
async def test_admin_category_crud_round_trip_over_http(client):
    create_resp = await client.post("/api/v1/admin/categories", json={"name": "Accesorios"})
    assert create_resp.status_code == 201
    category = create_resp.json()
    assert category["slug"] == "accesorios"
    assert category["parent_id"] is None

    duplicate_resp = await client.post("/api/v1/admin/categories", json={"name": "Accesorios"})
    assert duplicate_resp.status_code == 400

    rename_resp = await client.patch(
        f"/api/v1/admin/categories/{category['id']}", json={"name": "Accesorios de Moda"}
    )
    assert rename_resp.status_code == 200
    assert rename_resp.json()["name"] == "Accesorios de Moda"

    self_parent_resp = await client.patch(
        f"/api/v1/admin/categories/{category['id']}", json={"parent_id": category["id"]}
    )
    assert self_parent_resp.status_code == 400

    list_resp = await client.get("/api/v1/admin/categories")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    delete_resp = await client.delete(f"/api/v1/admin/categories/{category['id']}")
    assert delete_resp.status_code == 204

    list_after_delete = await client.get("/api/v1/admin/categories")
    assert list_after_delete.json() == []


@pytest.mark.asyncio
async def test_admin_import_failure_is_reported_as_bad_gateway(client):
    # No real AliExpress credentials are configured in this test env, so the live
    # call fails - this proves the endpoint routes/validates/logs correctly (502),
    # not the connector itself (that's covered separately).
    import_resp = await client.post(
        "/api/v1/admin/import", json={"source": "aliexpress", "external_id": "does-not-matter"}
    )
    assert import_resp.status_code == 502


@pytest.mark.asyncio
async def test_admin_product_and_variant_update_over_http(client):
    category_resp = await client.post("/api/v1/admin/categories", json={"name": "Maquillaje"})
    category_id = category_resp.json()["id"]

    async with client.session_factory() as session:
        product = Product(external_id="ext-1", source=ProductSource.manual, title="Labial mate")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="ext-1-red", cost_price=Decimal("5"), sale_price=Decimal("8"), stock=10
        )
        session.add(variant)
        await session.commit()
        product_id, variant_id = str(product.id), str(variant.id)

    update_resp = await client.patch(
        f"/api/v1/admin/products/{product_id}",
        json={"title": "Labial mate larga duración", "category_id": category_id},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["title"] == "Labial mate larga duración"
    assert update_resp.json()["category_id"] == category_id

    variant_update_resp = await client.patch(
        f"/api/v1/admin/products/{product_id}/variants/{variant_id}",
        json={"sale_price": "9.99", "stock": 0},
    )
    assert variant_update_resp.status_code == 200
    updated_variant = next(v for v in variant_update_resp.json()["variants"] if v["id"] == variant_id)
    assert updated_variant["sale_price"] == "9.99"
    assert updated_variant["stock"] == 0
