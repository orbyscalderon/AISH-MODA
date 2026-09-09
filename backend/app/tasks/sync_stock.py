import asyncio
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.connectors.registry import get_connector
from app.connectors.schemas import NormalizedProduct
from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.api_sync_log import ApiSyncLog
from app.models.product import Product, ProductStatus
from app.services.credentials import get_provider_credentials
from app.services.currency import convert
from app.services.pricing import compute_sale_price, get_margin_percent, get_shipping_cost

logger = logging.getLogger(__name__)
settings = get_settings()


@celery_app.task(name="app.tasks.sync_stock.sync_all_stock")
def sync_all_stock() -> None:
    asyncio.run(_sync_all_stock())


async def _sync_all_stock() -> None:
    async with AsyncSessionLocal() as db:
        stmt = select(Product).where(Product.status != ProductStatus.inactive)
        products = (await db.scalars(stmt)).all()

        for product in products:
            try:
                credentials = await get_provider_credentials(db, product.source.value)
                connector = get_connector(product.source, credentials)
            except ValueError:
                continue

            try:
                normalized = await connector.get_product_detail(product.external_id)
            except Exception as exc:
                logger.exception("Failed to refresh stock for product %s (%s)", product.id, product.source)
                db.add(
                    ApiSyncLog(
                        provider=product.source.value,
                        action="sync_stock",
                        status="error",
                        message=str(exc)[:2000],
                    )
                )
                continue
            finally:
                await connector.aclose()

            await _apply_normalized_stock(db, product, normalized)
            db.add(
                ApiSyncLog(
                    provider=product.source.value,
                    action="sync_stock",
                    status="success",
                    message=f"product {product.id} refreshed",
                )
            )

        await db.commit()


async def _apply_normalized_stock(db: AsyncSession, product: Product, normalized: NormalizedProduct) -> None:
    await db.refresh(product, attribute_names=["variants"])
    variants_by_sku = {v.sku: v for v in product.variants}
    margin_percent = await get_margin_percent(db, product.category_id, product.source)
    total_stock = 0

    for normalized_variant in normalized.variants:
        variant = variants_by_sku.get(normalized_variant.sku)
        if not variant:
            continue
        cost_price = await convert(normalized_variant.cost_price, normalized_variant.currency, settings.BASE_CURRENCY)
        variant.stock = normalized_variant.stock
        variant.cost_price = cost_price
        shipping_cost = get_shipping_cost(product.source, cost_price)
        variant.sale_price = compute_sale_price(cost_price, margin_percent=margin_percent, shipping_cost=shipping_cost)
        total_stock += variant.stock

    product.status = ProductStatus.active if total_stock > 0 else ProductStatus.out_of_stock
