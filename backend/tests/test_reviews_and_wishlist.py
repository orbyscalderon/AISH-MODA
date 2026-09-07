from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_user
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
        buyer = User(email="reviewer@test.com", hashed_password="x", full_name="Ana Pérez")
        session.add(buyer)
        await session.commit()
        await session.refresh(buyer)

    async def override_get_current_user() -> User:
        return buyer

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        ac.buyer = buyer  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


async def _seed_product(client) -> str:
    async with client.session_factory() as session:
        product = Product(external_id="review-1", source=ProductSource.manual, title="Producto reseñable")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="review-1-a", cost_price=Decimal("10"), sale_price=Decimal("20"), stock=5
        )
        session.add(variant)
        await session.commit()
        return str(product.id)


@pytest.mark.asyncio
async def test_create_review_and_see_it_in_summary(client):
    product_id = await _seed_product(client)

    create_resp = await client.post(f"/api/v1/products/{product_id}/reviews", json={"rating": 5, "comment": "Excelente"})
    assert create_resp.status_code == 201
    assert create_resp.json()["author_name"] == "Ana Pérez"

    summary_resp = await client.get(f"/api/v1/products/{product_id}/reviews")
    assert summary_resp.status_code == 200
    body = summary_resp.json()
    assert body["review_count"] == 1
    assert body["average_rating"] == 5.0
    assert body["reviews"][0]["comment"] == "Excelente"


@pytest.mark.asyncio
async def test_cannot_review_the_same_product_twice(client):
    product_id = await _seed_product(client)

    first = await client.post(f"/api/v1/products/{product_id}/reviews", json={"rating": 4})
    assert first.status_code == 201

    second = await client.post(f"/api/v1/products/{product_id}/reviews", json={"rating": 2})
    assert second.status_code == 400


@pytest.mark.asyncio
async def test_review_rating_must_be_1_to_5(client):
    product_id = await _seed_product(client)

    resp = await client.post(f"/api/v1/products/{product_id}/reviews", json={"rating": 6})
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_wishlist_add_list_and_remove(client):
    product_id = await _seed_product(client)

    add_resp = await client.post(f"/api/v1/wishlist/{product_id}")
    assert add_resp.status_code == 201

    # adding twice is idempotent, not an error
    add_again_resp = await client.post(f"/api/v1/wishlist/{product_id}")
    assert add_again_resp.status_code == 201

    list_resp = await client.get("/api/v1/wishlist")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["items"]) == 1
    assert list_resp.json()["items"][0]["id"] == product_id

    remove_resp = await client.delete(f"/api/v1/wishlist/{product_id}")
    assert remove_resp.status_code == 204

    empty_list_resp = await client.get("/api/v1/wishlist")
    assert empty_list_resp.json()["items"] == []
