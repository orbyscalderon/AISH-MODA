from urllib.parse import urlencode

from sqlalchemy.ext.asyncio import AsyncSession

from app.connectors.aliexpress import AliExpressConnector
from app.core.config import get_settings
from app.models.api_sync_log import ApiSyncLog
from app.models.order import Order
from app.models.product import Product, ProductSource
from app.services.credentials import get_provider_credentials

# Sources with a working purchase API wired in app/connectors.
AUTOMATED_SOURCES = {ProductSource.aliexpress}

# Sources fulfilled via an affiliate redirect rather than a direct purchase API.
AFFILIATE_SOURCES = {ProductSource.amazon}

AFFILIATE_LINK_TEMPLATES = {
    ProductSource.amazon: "https://www.amazon.com/dp/{external_id}?tag={partner_tag}",
}


class FulfillmentResult:
    def __init__(self, strategy: str, detail: str, succeeded: bool = True):
        self.strategy = strategy
        self.detail = detail
        # False only when the real dispatch attempt raised and this is the
        # manual-notification fallback - callers use this to decide whether the
        # item is safe to retry later (retrying a genuine api_purchase success
        # would re-place the order with the supplier).
        self.succeeded = succeeded


async def dispatch_order_item(
    db: AsyncSession, product: Product, order: Order, quantity: int
) -> FulfillmentResult:
    """Routes a paid order item to the right fulfillment strategy for its source,
    logging the outcome to api_sync_logs. Falls back to a manual notification
    (rather than failing checkout) if the automated path errors out.
    """
    try:
        if product.source in AUTOMATED_SOURCES:
            result = await _fulfill_via_api(db, product, order, quantity)
        elif product.source in AFFILIATE_SOURCES:
            result = _fulfill_via_affiliate_link(product)
        else:
            result = _fulfill_manually(product, order)
        log_status = "success"
    except Exception as exc:
        result = _fulfill_manually(product, order)
        result.succeeded = False
        log_status = "error"
        db.add(
            ApiSyncLog(
                provider=product.source.value,
                action="fulfillment",
                status="error",
                message=str(exc)[:2000],
            )
        )

    db.add(
        ApiSyncLog(
            provider=product.source.value,
            action="fulfillment",
            status=log_status,
            message=f"{result.strategy}: {result.detail}"[:2000],
        )
    )
    return result


async def _fulfill_via_api(db: AsyncSession, product: Product, order: Order, quantity: int) -> FulfillmentResult:
    credentials = await get_provider_credentials(db, product.source.value)
    connector = AliExpressConnector(credentials)
    try:
        response = await connector.create_order(
            product.external_id,
            {
                "quantity": quantity,
                "logistics_address": order.shipping_address,
            },
        )
        return FulfillmentResult("api_purchase", str(response))
    finally:
        await connector.aclose()


def _fulfill_via_affiliate_link(product: Product) -> FulfillmentResult:
    settings = get_settings()
    template = AFFILIATE_LINK_TEMPLATES[product.source]
    url = template.format(
        external_id=product.external_id,
        partner_tag=settings.AMAZON_PARTNER_TAG or "",
    )
    return FulfillmentResult("affiliate_redirect", url)


def _fulfill_manually(product: Product, order: Order) -> FulfillmentResult:
    origin_url = f"https://example-manual-lookup/{product.source.value}/{product.external_id}"
    detail = f"Manual purchase required for order {order.id}: {origin_url}?{urlencode({'ref': str(order.id)})}"
    return FulfillmentResult("manual_notification", detail)
