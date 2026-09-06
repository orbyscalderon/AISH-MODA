import asyncio
import logging

from app.connectors.aliexpress import AliExpressConnector
from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal
from app.models.api_sync_log import ApiSyncLog
from app.services.catalog import upsert_product
from app.services.credentials import get_provider_credentials

logger = logging.getLogger(__name__)

# Search terms that drive catalog discovery; move to a DB-backed config once
# the admin "product importer" panel covers scheduled/bulk imports too.
TRACKED_SEARCH_TERMS = ["vestido de noche", "maquillaje labial", "bolso de moda"]


@celery_app.task(name="app.tasks.sync_products.sync_all_products")
def sync_all_products() -> None:
    asyncio.run(_sync_all_products())


async def _sync_all_products() -> None:
    async with AsyncSessionLocal() as db:
        credentials = await get_provider_credentials(db, "aliexpress")
        connector = AliExpressConnector(credentials)
        try:
            for term in TRACKED_SEARCH_TERMS:
                try:
                    results = await connector.search_products(term)
                except Exception as exc:
                    logger.exception("Failed to search AliExpress for '%s'", term)
                    db.add(
                        ApiSyncLog(
                            provider="aliexpress", action="search", status="error", message=str(exc)[:2000]
                        )
                    )
                    continue

                for normalized in results:
                    await upsert_product(db, normalized)

                db.add(
                    ApiSyncLog(
                        provider="aliexpress",
                        action="search",
                        status="success",
                        message=f"'{term}': {len(results)} products",
                    )
                )

            await db.commit()
        finally:
            await connector.aclose()
