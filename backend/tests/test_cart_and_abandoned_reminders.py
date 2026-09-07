from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_user
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.cart import Cart, CartItem
from app.models.product import Product, ProductSource, ProductVariant
from app.models.user import User
from app.tasks.abandoned_carts import _send_abandoned_cart_reminders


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
        buyer = User(email="cart-buyer@test.com", hashed_password="x")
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


async def _seed_variant(client) -> str:
    async with client.session_factory() as session:
        product = Product(external_id="cart-1", source=ProductSource.manual, title="Vestido para el carrito")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku="cart-1-a", cost_price=Decimal("10"), sale_price=Decimal("18"), stock=5
        )
        session.add(variant)
        await session.commit()
        return str(variant.id)


@pytest.mark.asyncio
async def test_cart_sync_persists_and_get_reflects_it(client):
    variant_id = await _seed_variant(client)

    put_resp = await client.put("/api/v1/cart", json=[{"variant_id": variant_id, "quantity": 2}])
    assert put_resp.status_code == 200
    assert len(put_resp.json()["items"]) == 1
    assert put_resp.json()["items"][0]["quantity"] == 2
    assert put_resp.json()["items"][0]["title"] == "Vestido para el carrito"

    get_resp = await client.get("/api/v1/cart")
    assert get_resp.status_code == 200
    assert get_resp.json()["items"][0]["quantity"] == 2


@pytest.mark.asyncio
async def test_cart_sync_wholesale_replaces_previous_contents(client):
    variant_id = await _seed_variant(client)

    await client.put("/api/v1/cart", json=[{"variant_id": variant_id, "quantity": 5}])
    empty_resp = await client.put("/api/v1/cart", json=[])

    assert empty_resp.json()["items"] == []


@pytest.mark.asyncio
async def test_abandoned_cart_task_emails_only_old_untouched_carts(client):
    variant_id = await _seed_variant(client)
    await client.put("/api/v1/cart", json=[{"variant_id": variant_id, "quantity": 1}])

    # Backdate the cart's updated_at past the abandonment window, bypassing the
    # ORM's auto-now so this simulates "changed 3 hours ago, then left alone".
    async with client.session_factory() as session:
        from sqlalchemy import update

        old_time = datetime.now(timezone.utc) - timedelta(hours=3)
        await session.execute(update(Cart).values(updated_at=old_time))
        await session.commit()

    with patch(
        "app.tasks.abandoned_carts.send_abandoned_cart_email", return_value=None
    ) as mock_send, patch("app.tasks.abandoned_carts.AsyncSessionLocal", client.session_factory):
        await _send_abandoned_cart_reminders()

    mock_send.assert_called_once()
    call_args = mock_send.call_args.args
    assert call_args[0] == "cart-buyer@test.com"
    assert "Vestido para el carrito" in call_args[1]

    # A second run shouldn't re-email the same, unchanged cart.
    with patch(
        "app.tasks.abandoned_carts.send_abandoned_cart_email", return_value=None
    ) as mock_send_again, patch("app.tasks.abandoned_carts.AsyncSessionLocal", client.session_factory):
        await _send_abandoned_cart_reminders()

    mock_send_again.assert_not_called()


@pytest.mark.asyncio
async def test_abandoned_cart_task_skips_recently_changed_carts(client):
    variant_id = await _seed_variant(client)
    await client.put("/api/v1/cart", json=[{"variant_id": variant_id, "quantity": 1}])
    # updated_at is "now" (default) - well within the abandonment window, so no email yet.

    with patch(
        "app.tasks.abandoned_carts.send_abandoned_cart_email", return_value=None
    ) as mock_send, patch("app.tasks.abandoned_carts.AsyncSessionLocal", client.session_factory):
        await _send_abandoned_cart_reminders()

    mock_send.assert_not_called()
