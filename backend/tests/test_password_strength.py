import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.db.session import get_db
from app.main import app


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
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "password",
    ["short1", "alllettersnodigits", "12345678"],  # too short; no digit; no letter
)
async def test_register_rejects_weak_passwords(client, password):
    resp = await client.post("/api/v1/auth/register", json={"email": "weak@test.com", "password": password})
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_register_accepts_a_reasonable_password(client):
    resp = await client.post("/api/v1/auth/register", json={"email": "strong@test.com", "password": "correctHorse7"})
    assert resp.status_code == 201


@pytest.mark.asyncio
async def test_register_rejects_password_over_72_chars(client):
    resp = await client.post(
        "/api/v1/auth/register", json={"email": "toolong@test.com", "password": "a1" * 40}
    )
    assert resp.status_code == 422
