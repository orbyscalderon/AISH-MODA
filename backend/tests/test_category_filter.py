import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.category import Category
from app.models.product import Product, ProductSource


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
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        ac.session_factory = session_factory  # type: ignore[attr-defined]
        yield ac
    app.dependency_overrides.clear()
    await engine.dispose()


async def test_parent_category_includes_products_from_subcategories(client):
    async with client.session_factory() as s:
        moda = Category(name="Moda", slug="moda")
        s.add(moda)
        await s.flush()
        vestidos = Category(name="Vestidos", slug="moda-vestidos", parent_id=moda.id)
        bolsos = Category(name="Bolsos", slug="bolsos")
        s.add_all([vestidos, bolsos])
        await s.flush()
        noche = Category(name="Noche", slug="moda-vestidos-noche", parent_id=vestidos.id)
        s.add(noche)
        await s.flush()
        s.add_all([
            Product(external_id="a", source=ProductSource.manual, title="Vestido de noche", category_id=noche.id),
            Product(external_id="b", source=ProductSource.manual, title="Vestido simple", category_id=vestidos.id),
            Product(external_id="c", source=ProductSource.manual, title="Bolso", category_id=bolsos.id),
        ])
        await s.commit()
        ids = {"moda": str(moda.id), "vestidos": str(vestidos.id), "noche": str(noche.id)}

    async def titles(cat):
        resp = await client.get("/api/v1/products", params={"category_id": ids[cat]})
        return sorted(p["title"] for p in resp.json())

    assert await titles("moda") == ["Vestido de noche", "Vestido simple"]
    assert await titles("vestidos") == ["Vestido de noche", "Vestido simple"]
    assert await titles("noche") == ["Vestido de noche"]
