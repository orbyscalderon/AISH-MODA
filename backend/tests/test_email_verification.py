from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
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

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


@pytest.mark.asyncio
async def test_register_sends_verification_email_and_starts_unverified(client):
    with patch("app.api.v1.endpoints.auth.send_verification_email", return_value=None) as mock_send:
        resp = await client.post(
            "/api/v1/auth/register",
            json={"email": "new@test.com", "password": "supersecret123"},
        )

    assert resp.status_code == 201
    assert resp.json()["is_verified"] is False
    mock_send.assert_called_once()


@pytest.mark.asyncio
async def test_verify_email_with_valid_token_marks_user_verified(client):
    with patch("app.api.v1.endpoints.auth.send_verification_email", return_value=None) as mock_send:
        await client.post(
            "/api/v1/auth/register", json={"email": "verify-me@test.com", "password": "supersecret123"}
        )

    verify_url = mock_send.call_args.args[1]
    token = verify_url.split("token=")[1]

    resp = await client.post("/api/v1/auth/verify-email", json={"token": token})
    assert resp.status_code == 200

    async with client.session_factory() as session:
        user = await session.scalar(select(User).where(User.email == "verify-me@test.com"))
        assert user.is_verified is True
        assert user.email_verification_token_hash is None


@pytest.mark.asyncio
async def test_verify_email_rejects_unknown_token(client):
    resp = await client.post("/api/v1/auth/verify-email", json={"token": "not-a-real-token"})
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_login_works_before_verification_but_checkout_is_blocked(client):
    with patch("app.api.v1.endpoints.auth.send_verification_email", return_value=None):
        await client.post(
            "/api/v1/auth/register", json={"email": "unverified@test.com", "password": "supersecret123"}
        )

    login_resp = await client.post(
        "/api/v1/auth/login",
        data={"username": "unverified@test.com", "password": "supersecret123"},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    checkout_resp = await client.post(
        "/api/v1/orders/checkout",
        json={"items": [], "shipping_address": {
            "full_name": "x", "phone": "x", "address_line1": "x", "city": "x",
            "state": "x", "postal_code": "x", "country": "x",
        }},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert checkout_resp.status_code == 403


@pytest.mark.asyncio
async def test_resend_verification_does_not_leak_account_existence(client):
    with patch("app.api.v1.endpoints.auth.send_verification_email", return_value=None) as mock_send:
        resp = await client.post("/api/v1/auth/resend-verification", json={"email": "nobody@test.com"})

    assert resp.status_code == 200
    mock_send.assert_not_called()
