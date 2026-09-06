from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.security import hash_password, hash_token, verify_password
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
async def test_forgot_password_issues_a_working_reset_token(client):
    async with client.session_factory() as session:
        user = User(email="reset-me@test.com", hashed_password=hash_password("old-password"))
        session.add(user)
        await session.commit()

    with patch("app.api.v1.endpoints.auth.send_password_reset_email", return_value=None) as mock_send:
        resp = await client.post("/api/v1/auth/forgot-password", json={"email": "reset-me@test.com"})

    assert resp.status_code == 200
    mock_send.assert_called_once()
    reset_url = mock_send.call_args.args[1]
    token = reset_url.split("token=")[1]

    reset_resp = await client.post(
        "/api/v1/auth/reset-password", json={"token": token, "new_password": "new-password-123"}
    )
    assert reset_resp.status_code == 200

    async with client.session_factory() as session:
        from sqlalchemy import select

        updated_user = await session.scalar(select(User).where(User.email == "reset-me@test.com"))
        assert verify_password("new-password-123", updated_user.hashed_password)
        assert verify_password("old-password", updated_user.hashed_password) is False
        assert updated_user.password_reset_token_hash is None


@pytest.mark.asyncio
async def test_forgot_password_does_not_leak_whether_email_exists(client):
    with patch("app.api.v1.endpoints.auth.send_password_reset_email", return_value=None) as mock_send:
        resp = await client.post("/api/v1/auth/forgot-password", json={"email": "nobody@test.com"})

    assert resp.status_code == 200
    mock_send.assert_not_called()


@pytest.mark.asyncio
async def test_reset_password_rejects_expired_token(client):
    async with client.session_factory() as session:
        user = User(
            email="expired@test.com",
            hashed_password=hash_password("old-password"),
            password_reset_token_hash=hash_token("some-token"),
            password_reset_expires_at=datetime.now(timezone.utc) - timedelta(hours=2),
        )
        session.add(user)
        await session.commit()

    resp = await client.post(
        "/api/v1/auth/reset-password", json={"token": "some-token", "new_password": "whatever123"}
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_reset_password_rejects_unknown_token(client):
    resp = await client.post(
        "/api/v1/auth/reset-password", json={"token": "does-not-exist", "new_password": "whatever123"}
    )
    assert resp.status_code == 400
