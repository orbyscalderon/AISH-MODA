"""Fulfillment queue, admin refunds, sales tax capture, returns, guest
cancellation, account self-service, customers/reviews admin, contact form."""
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import Depends
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin, get_current_user
from app.core.security import hash_password
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import Product, ProductSource, ProductVariant
from app.models.review import Review
from app.models.user import User

ADDRESS = {
    "full_name": "Ana Cliente", "phone": "5555555555", "address_line1": "1 Main St",
    "city": "Miami", "state": "FL", "postal_code": "33101", "country": "US",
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

    async with session_factory() as session:
        admin_user = User(email="admin@test.com", hashed_password="x", is_admin=True, is_verified=True)
        customer = User(
            email="ana@test.com", hashed_password=hash_password("Secreta123"), full_name="Ana", is_verified=True
        )
        session.add_all([admin_user, customer])
        await session.commit()

    async def override_admin() -> User:
        return admin_user

    # Resolved through get_db like the real dependency, so the endpoint and the
    # current user share one session (same as production).
    async def override_user(db=Depends(get_db)) -> User:
        return await db.get(User, customer.id)

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_admin] = override_admin
    app.dependency_overrides[get_current_user] = override_user

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        ac.customer = customer  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


async def _seed_order(
    client,
    status: OrderStatus = OrderStatus.processing,
    source: ProductSource = ProductSource.shein,
    guest: bool = False,
    payment_intent: str | None = "pi_123",
    **order_fields,
) -> tuple[str, str]:
    async with client.session_factory() as session:
        product = Product(external_id=f"ext-{uuid.uuid4().hex[:6]}", source=source, title="Vestido floral")
        session.add(product)
        await session.flush()
        variant = ProductVariant(
            product_id=product.id, sku=f"sku-{uuid.uuid4().hex[:6]}", size="M", color="Rojo",
            cost_price=Decimal("10"), sale_price=Decimal("25"), stock=4,
        )
        session.add(variant)
        await session.flush()
        order = Order(
            user_id=None if guest else client.customer.id,
            guest_email="guest@test.com" if guest else None,
            status=status,
            payment_method="stripe",
            shipping_address=ADDRESS,
            total_amount=Decimal("50.00"),
            stripe_payment_intent_id=payment_intent,
            stripe_checkout_session_id=f"cs_{uuid.uuid4().hex}",
            **order_fields,
        )
        session.add(order)
        await session.flush()
        item = OrderItem(order_id=order.id, variant_id=variant.id, quantity=2, unit_price=Decimal("25"))
        session.add(item)
        await session.commit()
        return str(order.id), str(item.id)


# --- Webhook -> fulfillment queue + admin alert + tax --------------------------------


async def test_paid_shein_order_lands_in_queue_and_alerts_admin(client):
    order_id, item_id = await _seed_order(client, status=OrderStatus.pending, payment_intent=None)
    async with client.session_factory() as session:
        session_id = (await session.get(Order, uuid.UUID(order_id))).stripe_checkout_session_id

    event = {
        "type": "checkout.session.completed",
        "data": {"object": {"id": session_id, "payment_intent": "pi_new", "total_details": {"amount_tax": 350}}},
    }
    admin_mail = AsyncMock()
    with patch("app.api.webhooks.verify_webhook_event", return_value=event), patch(
        "app.api.webhooks.send_order_confirmation_email", new=AsyncMock()
    ), patch("app.api.webhooks.send_admin_purchase_needed_email", new=admin_mail):
        resp = await client.post("/webhooks/stripe", content=b"{}", headers={"stripe-signature": "x"})
    assert resp.status_code == 200

    manual_items = admin_mail.call_args.args[1]
    assert len(manual_items) == 1
    assert manual_items[0]["source"] == "shein"
    assert manual_items[0]["url"].startswith("https://us.shein.com/")

    async with client.session_factory() as session:
        order = await session.get(Order, uuid.UUID(order_id))
        assert order.status == OrderStatus.processing
        assert order.tax_amount == Decimal("3.50")

    queue = (await client.get("/api/v1/admin/fulfillment/queue")).json()
    assert [row["order_item_id"] for row in queue] == [item_id]
    assert queue[0]["shipping_address"]["state"] == "FL"
    assert queue[0]["fulfillment_strategy"] == "manual_notification"


async def test_mark_purchased_removes_from_queue_and_blocks_self_cancel(client):
    order_id, item_id = await _seed_order(client)

    resp = await client.post(f"/api/v1/admin/order-items/{item_id}/mark-purchased", json={"supplier_order_id": "GSH123"})
    assert resp.status_code == 200
    assert resp.json()["items"][0]["supplier_order_id"] == "GSH123"
    assert (await client.get("/api/v1/admin/fulfillment/queue")).json() == []

    with patch("app.api.v1.endpoints.orders.refund_payment_intent") as refund:
        cancel = await client.post(f"/api/v1/orders/{order_id}/cancel")
    assert cancel.status_code == 409
    refund.assert_not_called()


async def test_async_fulfillment_enqueues_instead_of_dispatching_inline(client):
    order_id, _ = await _seed_order(client, status=OrderStatus.pending, payment_intent=None)
    async with client.session_factory() as session:
        session_id = (await session.get(Order, uuid.UUID(order_id))).stripe_checkout_session_id
    event = {"type": "checkout.session.completed", "data": {"object": {"id": session_id, "payment_intent": "pi"}}}

    with patch("app.api.webhooks.verify_webhook_event", return_value=event), patch(
        "app.api.webhooks.settings.FULFILLMENT_ASYNC", True
    ), patch("app.api.webhooks.celery_app.send_task") as send_task, patch(
        "app.api.webhooks.fulfill_paid_order", new=AsyncMock()
    ) as inline:
        resp = await client.post("/webhooks/stripe", content=b"{}", headers={"stripe-signature": "x"})
    assert resp.status_code == 200
    send_task.assert_called_once()
    inline.assert_not_called()
    async with client.session_factory() as session:
        assert (await session.get(Order, uuid.UUID(order_id))).status == OrderStatus.paid


# --- Admin refunds -------------------------------------------------------------------


async def test_admin_partial_then_full_refund(client):
    order_id, _ = await _seed_order(client, tax_amount=Decimal("4.00"))

    with patch("app.api.v1.endpoints.admin.refund_payment_intent") as refund, patch(
        "app.api.v1.endpoints.admin.send_refund_email", new=AsyncMock()
    ):
        partial = await client.post(f"/api/v1/admin/orders/{order_id}/refund", json={"amount": "10.00"})
        assert partial.status_code == 200
        assert Decimal(partial.json()["refunded_amount"]) == Decimal("10.00")
        assert partial.json()["status"] == "processing"

        too_much = await client.post(f"/api/v1/admin/orders/{order_id}/refund", json={"amount": "100"})
        assert too_much.status_code == 400

        rest = await client.post(f"/api/v1/admin/orders/{order_id}/refund", json={"restock": True})
        assert rest.status_code == 200
        body = rest.json()
        assert Decimal(body["refunded_amount"]) == Decimal("54.00")  # 50 + 4 tax
        assert body["status"] == "cancelled"
        assert refund.call_args_list[1].args == ("pi_123", Decimal("44.00"))

        again = await client.post(f"/api/v1/admin/orders/{order_id}/refund", json={})
        assert again.status_code == 409

    async with client.session_factory() as session:
        order = await session.get(Order, uuid.UUID(order_id))
        await session.refresh(order, attribute_names=["items"])
        variant = await session.get(ProductVariant, order.items[0].variant_id)
        assert variant.stock == 6  # 4 + 2 restocked


async def test_refund_of_delivered_order_keeps_status(client):
    order_id, _ = await _seed_order(client, status=OrderStatus.delivered)
    with patch("app.api.v1.endpoints.admin.refund_payment_intent"), patch(
        "app.api.v1.endpoints.admin.send_refund_email", new=AsyncMock()
    ):
        resp = await client.post(f"/api/v1/admin/orders/{order_id}/refund", json={})
    assert resp.json()["status"] == "delivered"
    assert Decimal(resp.json()["refunded_amount"]) == Decimal("50.00")


async def test_marking_shipped_records_timestamp(client):
    order_id, _ = await _seed_order(client)
    with patch("app.api.v1.endpoints.admin.send_shipping_notification_email", new=AsyncMock()):
        resp = await client.patch(f"/api/v1/admin/orders/{order_id}", json={"status": "shipped"})
    assert resp.json()["shipped_at"] is not None


# --- Returns + guest cancel ----------------------------------------------------------


async def test_return_request_flow(client):
    processing_id, _ = await _seed_order(client)
    resp = await client.post(f"/api/v1/orders/{processing_id}/return-request", json={"reason": "No me quedó bien"})
    assert resp.status_code == 409  # not shipped yet

    delivered_id, _ = await _seed_order(
        client, status=OrderStatus.delivered, delivered_at=datetime.now(timezone.utc) - timedelta(days=3)
    )
    with patch("app.api.v1.endpoints.orders.send_admin_return_request_email", new=AsyncMock()) as mail:
        ok = await client.post(f"/api/v1/orders/{delivered_id}/return-request", json={"reason": "No me quedó bien"})
        dup = await client.post(f"/api/v1/orders/{delivered_id}/return-request", json={"reason": "Otra vez"})
    assert ok.status_code == 200
    assert ok.json()["return_reason"] == "No me quedó bien"
    assert dup.status_code == 409
    mail.assert_awaited_once()

    old_id, _ = await _seed_order(
        client, status=OrderStatus.delivered, delivered_at=datetime.now(timezone.utc) - timedelta(days=45)
    )
    late = await client.post(f"/api/v1/orders/{old_id}/return-request", json={"reason": "Muy tarde ya"})
    assert late.status_code == 409


async def test_guest_can_cancel_with_order_id_and_email(client):
    order_id, _ = await _seed_order(client, guest=True)

    wrong = await client.post(f"/api/v1/orders/guest/{order_id}/cancel", params={"email": "otro@test.com"})
    assert wrong.status_code == 404

    with patch("app.api.v1.endpoints.orders.refund_payment_intent") as refund:
        resp = await client.post(f"/api/v1/orders/guest/{order_id}/cancel", params={"email": "guest@test.com"})
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"
    refund.assert_called_once_with("pi_123")


# --- Account self-service ------------------------------------------------------------


async def test_profile_password_and_account_deletion(client):
    resp = await client.patch(
        "/api/v1/auth/me", json={"full_name": "Ana María", "default_shipping_address": ADDRESS}
    )
    assert resp.status_code == 200
    assert resp.json()["full_name"] == "Ana María"
    assert resp.json()["default_shipping_address"]["city"] == "Miami"

    bad = await client.post(
        "/api/v1/auth/change-password", json={"current_password": "nope", "new_password": "Nueva1234"}
    )
    assert bad.status_code == 400
    good = await client.post(
        "/api/v1/auth/change-password", json={"current_password": "Secreta123", "new_password": "Nueva1234"}
    )
    assert good.status_code == 200

    wrong = await client.request("DELETE", "/api/v1/auth/me", json={"password": "Secreta123"})
    assert wrong.status_code == 400
    deleted = await client.request("DELETE", "/api/v1/auth/me", json={"password": "Nueva1234"})
    assert deleted.status_code == 200

    async with client.session_factory() as session:
        user = await session.get(User, client.customer.id)
        assert user.email.endswith("@deleted.invalid")
        assert user.is_active is False
        assert user.default_shipping_address is None


# --- Customers + reviews admin -------------------------------------------------------


async def test_customers_list_and_block(client):
    await _seed_order(client)  # 50.00 confirmed for ana
    customers = (await client.get("/api/v1/admin/customers", params={"q": "ana"})).json()
    assert len(customers) == 1
    assert customers[0]["order_count"] == 1
    assert Decimal(customers[0]["total_spent"]) == Decimal("50.00")

    blocked = await client.patch(f"/api/v1/admin/customers/{customers[0]['id']}", json={"is_active": False})
    assert blocked.status_code == 200
    assert blocked.json()["is_active"] is False

    login = await client.post("/api/v1/auth/login", data={"username": "ana@test.com", "password": "Secreta123"})
    assert login.status_code == 403

    admins = [c for c in (await client.get("/api/v1/admin/customers")).json() if c["is_admin"]]
    refused = await client.patch(f"/api/v1/admin/customers/{admins[0]['id']}", json={"is_active": False})
    assert refused.status_code == 400


async def test_admin_review_list_filters_by_rating(client):
    async with client.session_factory() as session:
        product = Product(external_id="rev-1", source=ProductSource.manual, title="Bolso")
        session.add(product)
        await session.flush()
        session.add(Review(product_id=product.id, user_id=client.customer.id, rating=1, comment="Malo"))
        await session.commit()

    rows = (await client.get("/api/v1/admin/reviews", params={"max_rating": 2})).json()
    assert len(rows) == 1
    assert rows[0]["product_title"] == "Bolso"
    assert rows[0]["user_email"] == "ana@test.com"
    assert (await client.get("/api/v1/admin/reviews", params={"max_rating": 0})).json() == []


# --- Contact form --------------------------------------------------------------------


async def test_contact_form_emails_admin_and_drops_honeypot(client):
    payload = {"name": "Luis", "email": "luis@test.com", "message": "¿Cuándo llega mi pedido?"}
    with patch("app.api.v1.endpoints.contact.send_contact_message_email", new=AsyncMock()) as mail:
        ok = await client.post("/api/v1/contact", json=payload)
        bot = await client.post("/api/v1/contact", json={**payload, "website": "spam.example"})
    assert ok.status_code == 202
    assert bot.status_code == 202
    mail.assert_awaited_once()


# --- Stripe Tax + auto-deliver -------------------------------------------------------


def test_automatic_tax_session_uses_customer_with_shipping_address():
    from app.services import payments

    with patch.object(payments.settings, "STRIPE_SECRET_KEY", "sk_test"), patch.object(
        payments.settings, "STRIPE_AUTOMATIC_TAX", True
    ), patch("stripe.Customer.create", return_value=SimpleNamespace(id="cus_1")) as customer, patch(
        "stripe.checkout.Session.create", return_value=MagicMock()
    ) as session:
        payments.create_checkout_session(
            uuid.uuid4(), [{"title": "Vestido", "unit_price": Decimal("25"), "quantity": 1}],
            customer_email="ana@test.com", shipping_address=ADDRESS,
        )

    assert customer.call_args.kwargs["shipping"]["address"]["state"] == "FL"
    kwargs = session.call_args.kwargs
    assert kwargs["automatic_tax"] == {"enabled": True}
    assert kwargs["customer"] == "cus_1"
    assert "customer_email" not in kwargs
    price_data = kwargs["line_items"][0]["price_data"]
    assert price_data["tax_behavior"] == "exclusive"
    assert price_data["product_data"]["tax_code"] == "txcd_30011000"


async def test_auto_deliver_marks_old_shipments_delivered(client):
    old_id, _ = await _seed_order(
        client, status=OrderStatus.shipped, shipped_at=datetime.now(timezone.utc) - timedelta(days=30)
    )
    recent_id, _ = await _seed_order(
        client, status=OrderStatus.shipped, shipped_at=datetime.now(timezone.utc) - timedelta(days=2)
    )
    from app.tasks import fulfillment as tasks

    with patch.object(tasks.settings, "AUTO_DELIVER_AFTER_DAYS", 21), patch.object(
        tasks, "AsyncSessionLocal", client.session_factory
    ):
        count = await tasks._auto_deliver_shipped_orders()
    assert count == 1

    async with client.session_factory() as session:
        assert (await session.get(Order, uuid.UUID(old_id))).status == OrderStatus.delivered
        assert (await session.get(Order, uuid.UUID(recent_id))).status == OrderStatus.shipped


async def test_newsletter_subscribe_is_idempotent_and_listed_for_admin(client):
    first = await client.post("/api/v1/newsletter", json={"email": "Fan@Test.com"})
    again = await client.post("/api/v1/newsletter", json={"email": "fan@test.com"})
    bot = await client.post("/api/v1/newsletter", json={"email": "bot@test.com", "website": "x"})
    assert first.status_code == again.status_code == bot.status_code == 202
    assert first.json() == bot.json()  # never reveals who is subscribed

    listed = await client.get("/api/v1/admin/newsletter")
    assert listed.status_code == 200
    assert [s["email"] for s in listed.json()] == ["fan@test.com"]


async def test_require_admin_2fa_blocks_admin_without_totp(client):
    from app.core.config import get_settings

    settings = get_settings()
    with patch.object(settings, "REQUIRE_ADMIN_2FA", True):
        blocked = await client.get("/api/v1/admin/newsletter")
    assert blocked.status_code == 403
    assert "2FA" in blocked.json()["detail"]
    assert (await client.get("/api/v1/admin/newsletter")).status_code == 200
