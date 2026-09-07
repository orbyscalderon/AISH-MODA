import pyotp
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.security import hash_password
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

    async with session_factory() as session:
        admin = User(
            email="admin2fa@test.com",
            hashed_password=hash_password("adminpass123"),
            is_admin=True,
            is_verified=True,
        )
        session.add(admin)
        await session.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


async def _login(client, totp_code: str | None = None):
    data = {"username": "admin2fa@test.com", "password": "adminpass123"}
    if totp_code:
        data["totp_code"] = totp_code
    return await client.post(
        "/api/v1/auth/login", data=data, headers={"Content-Type": "application/x-www-form-urlencoded"}
    )


@pytest.mark.asyncio
async def test_full_totp_setup_enable_and_enforced_login(client):
    login_resp = await _login(client)
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    setup_resp = await client.post("/api/v1/auth/2fa/setup", headers=headers)
    assert setup_resp.status_code == 200
    secret = setup_resp.json()["secret"]
    assert "otpauth://" in setup_resp.json()["provisioning_uri"]

    wrong_enable = await client.post("/api/v1/auth/2fa/enable", json={"code": "000000"}, headers=headers)
    assert wrong_enable.status_code == 400

    valid_code = pyotp.TOTP(secret).now()
    enable_resp = await client.post("/api/v1/auth/2fa/enable", json={"code": valid_code}, headers=headers)
    assert enable_resp.status_code == 200

    # Login without a code now fails, asking specifically for 2FA (not a generic auth error)
    no_code_login = await _login(client)
    assert no_code_login.status_code == 401
    assert "dos factores" in no_code_login.json()["detail"]

    wrong_code_login = await _login(client, totp_code="000000")
    assert wrong_code_login.status_code == 401

    fresh_code = pyotp.TOTP(secret).now()
    good_login = await _login(client, totp_code=fresh_code)
    assert good_login.status_code == 200
    new_token = good_login.json()["access_token"]

    disable_resp = await client.post(
        "/api/v1/auth/2fa/disable",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"Authorization": f"Bearer {new_token}"},
    )
    assert disable_resp.status_code == 200

    # 2FA off again - plain login works with no code
    final_login = await _login(client)
    assert final_login.status_code == 200


@pytest.mark.asyncio
async def test_non_admin_cannot_use_2fa_endpoints(client):
    async with client.session_factory() as session:
        regular_user = User(
            email="regular@test.com", hashed_password=hash_password("pass12345"), is_verified=True
        )
        session.add(regular_user)
        await session.commit()

    login_resp = await client.post(
        "/api/v1/auth/login",
        data={"username": "regular@test.com", "password": "pass12345"},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    token = login_resp.json()["access_token"]

    setup_resp = await client.post(
        "/api/v1/auth/2fa/setup", headers={"Authorization": f"Bearer {token}"}
    )
    assert setup_resp.status_code == 403
