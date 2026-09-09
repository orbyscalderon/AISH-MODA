import csv
import io
from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.deps import get_current_admin
from app.api.v1.endpoints.admin import CSV_COLUMNS
from app.db.base_all import Base
from app.db.session import get_db
from app.main import app
from app.models.api_sync_log import ApiSyncLog
from app.models.audit_log import AdminAuditLog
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
        ac.admin_id = admin_user.id  # type: ignore[attr-defined]
        yield ac

    app.dependency_overrides.clear()
    await engine.dispose()


def _csv_bytes(rows: list[dict[str, str]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_COLUMNS)
    writer.writeheader()
    for row in rows:
        full_row = {col: row.get(col, "") for col in CSV_COLUMNS}
        writer.writerow(full_row)
    return buffer.getvalue().encode("utf-8")


def _blank_row(**overrides: str) -> dict[str, str]:
    row = {col: "" for col in CSV_COLUMNS}
    row.update(overrides)
    return row


async def _seed_product(client, *, external_id="seed-1", variants=1):
    async with client.session_factory() as session:
        product = Product(
            external_id=external_id,
            source=ProductSource.manual,
            title="Bolso original",
            description="Descripcion original",
            brand="AISH",
            status=ProductStatus.active,
        )
        session.add(product)
        await session.flush()

        created_variants = []
        for i in range(variants):
            variant = ProductVariant(
                product_id=product.id,
                sku=f"{external_id}-sku-{i}",
                color="Negro",
                cost_price=Decimal("10.00"),
                sale_price=Decimal("20.00"),
                stock=5,
            )
            session.add(variant)
            created_variants.append(variant)
        await session.commit()
        for v in created_variants:
            await session.refresh(v)
        await session.refresh(product)
        return product, created_variants


@pytest.mark.asyncio
async def test_export_produces_one_row_per_variant_with_shared_product_columns(client):
    await _seed_product(client, external_id="multi-1", variants=2)

    resp = await client.get("/api/v1/admin/products/export")

    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    assert "attachment; filename=" in resp.headers["content-disposition"]

    reader = csv.DictReader(io.StringIO(resp.text))
    assert reader.fieldnames == CSV_COLUMNS
    rows = list(reader)
    assert len(rows) == 2

    # Same product spans two rows, sharing product-level columns but with distinct variant columns.
    assert rows[0]["product_id"] == rows[1]["product_id"]
    assert rows[0]["title"] == "Bolso original"
    assert {rows[0]["sku"], rows[1]["sku"]} == {"multi-1-sku-0", "multi-1-sku-1"}
    assert rows[0]["variant_id"] != rows[1]["variant_id"]


@pytest.mark.asyncio
async def test_export_includes_product_with_no_variants(client):
    async with client.session_factory() as session:
        product = Product(external_id="no-variant-1", source=ProductSource.manual, title="Sin variantes")
        session.add(product)
        await session.commit()

    resp = await client.get("/api/v1/admin/products/export")
    rows = list(csv.DictReader(io.StringIO(resp.text)))
    assert len(rows) == 1
    assert rows[0]["title"] == "Sin variantes"
    assert rows[0]["variant_id"] == ""
    assert rows[0]["sku"] == ""


@pytest.mark.asyncio
async def test_import_creates_new_product_and_variant_when_ids_blank(client):
    rows = [
        _blank_row(
            title="Nuevo producto CSV",
            brand="AISH",
            sku="csv-new-1",
            cost_price="8.00",
            sale_price="15.00",
            stock="4",
            color="Rojo",
        )
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body == {"created": 1, "updated": 0, "errors": []}

    async with client.session_factory() as session:
        variant = await session.scalar(select(ProductVariant).where(ProductVariant.sku == "csv-new-1"))
        assert variant is not None
        assert variant.color == "Rojo"
        assert variant.sale_price == Decimal("15.00")
        product = await session.get(Product, variant.product_id)
        assert product.title == "Nuevo producto CSV"
        assert product.source == ProductSource.manual
        assert product.external_id.startswith("manual-")


@pytest.mark.asyncio
async def test_import_updates_existing_product_and_variant_leaving_blank_cells_unchanged(client):
    product, variants = await _seed_product(client, external_id="upd-1", variants=1)
    variant = variants[0]

    rows = [
        _blank_row(
            product_id=str(product.id),
            variant_id=str(variant.id),
            # title/brand/description left blank on purpose -> should stay unchanged
            sale_price="99.99",
            stock="42",
        )
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )

    assert resp.status_code == 200
    assert resp.json() == {"created": 0, "updated": 1, "errors": []}

    async with client.session_factory() as session:
        refreshed_product = await session.get(Product, product.id)
        refreshed_variant = await session.get(ProductVariant, variant.id)
        assert refreshed_product.title == "Bolso original"  # unchanged (blank cell)
        assert refreshed_product.brand == "AISH"  # unchanged
        assert refreshed_variant.sale_price == Decimal("99.99")  # updated
        assert refreshed_variant.stock == 42  # updated
        assert refreshed_variant.color == "Negro"  # unchanged (blank cell)


@pytest.mark.asyncio
async def test_import_adds_new_variant_to_existing_product_when_only_product_id_given(client):
    product, _ = await _seed_product(client, external_id="addvar-1", variants=1)

    rows = [
        _blank_row(
            product_id=str(product.id),
            sku="addvar-1-new-size",
            size="L",
            cost_price="9.00",
            sale_price="18.00",
            stock="7",
        )
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )

    assert resp.status_code == 200
    assert resp.json() == {"created": 1, "updated": 0, "errors": []}

    async with client.session_factory() as session:
        result = await session.scalars(select(ProductVariant).where(ProductVariant.product_id == product.id))
        variants = result.all()
        assert len(variants) == 2
        skus = {v.sku for v in variants}
        assert "addvar-1-new-size" in skus


@pytest.mark.asyncio
async def test_import_reports_per_row_errors_without_blocking_or_partially_committing_others(client):
    product, variants = await _seed_product(client, external_id="mix-1", variants=1)
    existing_sku = variants[0].sku

    rows = [
        # Row 1: valid new product/variant -> should be created.
        _blank_row(title="Valid producto", sku="mix-1-valid", cost_price="5.00", sale_price="9.00", stock="2"),
        # Row 2: duplicate sku (already exists) -> should error and NOT create anything.
        _blank_row(title="Producto duplicado", sku=existing_sku, cost_price="5.00", sale_price="9.00", stock="1"),
        # Row 3: missing sku entirely -> should error.
        _blank_row(title="Sin sku", cost_price="5.00", sale_price="9.00", stock="1"),
        # Row 4: malformed price -> should error.
        _blank_row(title="Precio invalido", sku="mix-1-badprice", cost_price="not-a-number", sale_price="9.00", stock="1"),
        # Row 5: another valid new product -> should be created despite the failures around it.
        _blank_row(title="Otro producto valido", sku="mix-1-valid-2", cost_price="3.00", sale_price="6.00", stock="9"),
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["created"] == 2
    assert body["updated"] == 0
    assert len(body["errors"]) == 3
    error_rows = {e["row"] for e in body["errors"]}
    assert error_rows == {2, 3, 4}

    async with client.session_factory() as session:
        valid1 = await session.scalar(select(ProductVariant).where(ProductVariant.sku == "mix-1-valid"))
        valid2 = await session.scalar(select(ProductVariant).where(ProductVariant.sku == "mix-1-valid-2"))
        assert valid1 is not None
        assert valid2 is not None

        # The failed rows must not have created partial products/variants.
        bad_price = await session.scalar(select(ProductVariant).where(ProductVariant.sku == "mix-1-badprice"))
        assert bad_price is None
        dup_count = (
            await session.scalars(select(ProductVariant).where(ProductVariant.sku == existing_sku))
        ).all()
        assert len(dup_count) == 1  # still just the original, no duplicate row was committed

        no_sku_products = await session.scalars(select(Product).where(Product.title == "Sin sku"))
        assert no_sku_products.first() is None  # nothing orphaned from the failed row


@pytest.mark.asyncio
async def test_import_logs_sync_log_and_audit_log(client):
    rows = [
        _blank_row(title="Auditado", sku="audit-sku-1", cost_price="1.00", sale_price="2.00", stock="1"),
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )
    assert resp.status_code == 200

    async with client.session_factory() as session:
        sync_log = await session.scalar(select(ApiSyncLog).where(ApiSyncLog.provider == "manual_csv"))
        assert sync_log is not None
        assert sync_log.action == "import"
        assert sync_log.status == "success"

        audit_entry = await session.scalar(
            select(AdminAuditLog).where(AdminAuditLog.action == "product.import_csv")
        )
        assert audit_entry is not None
        assert audit_entry.details["created"] == "1"


@pytest.mark.asyncio
async def test_import_rejects_mismatched_product_and_variant_ids(client):
    product_a, variants_a = await _seed_product(client, external_id="mismatch-a", variants=1)
    product_b, _ = await _seed_product(client, external_id="mismatch-b", variants=1)

    rows = [
        _blank_row(product_id=str(product_b.id), variant_id=str(variants_a[0].id), stock="1"),
    ]
    resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", _csv_bytes(rows), "text/csv")},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["created"] == 0
    assert body["updated"] == 0
    assert len(body["errors"]) == 1
    assert "does not match" in body["errors"][0]["message"]


@pytest.mark.asyncio
async def test_export_then_reimport_unmodified_is_a_data_noop(client):
    await _seed_product(client, external_id="roundtrip-1", variants=2)

    export_resp = await client.get("/api/v1/admin/products/export")
    csv_text = export_resp.text

    import_resp = await client.post(
        "/api/v1/admin/products/import-csv",
        files={"file": ("import.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    assert import_resp.status_code == 200
    body = import_resp.json()
    assert body["created"] == 0
    assert body["updated"] == 2
    assert body["errors"] == []

    async with client.session_factory() as session:
        variants = (
            await session.scalars(
                select(ProductVariant).where(ProductVariant.sku.in_(["roundtrip-1-sku-0", "roundtrip-1-sku-1"]))
            )
        ).all()
        assert len(variants) == 2
        for v in variants:
            assert v.sale_price == Decimal("20.00")
            assert v.stock == 5
