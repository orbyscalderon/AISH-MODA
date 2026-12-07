import logging
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.connectors.aliexpress import AliExpressConnector
from app.core.config import get_settings
from app.models.api_sync_log import ApiSyncLog
from app.models.order import Order, OrderItem
from app.models.product import Product, ProductSource, ProductVariant
from app.services.credentials import get_provider_credentials

logger = logging.getLogger(__name__)

# Sources with a working purchase API wired in app/connectors.
AUTOMATED_SOURCES = {ProductSource.aliexpress}

# Sources fulfilled via an affiliate redirect rather than a direct purchase API.
AFFILIATE_SOURCES = {ProductSource.amazon}

AFFILIATE_LINK_TEMPLATES = {
    ProductSource.amazon: "https://www.amazon.com/dp/{external_id}?tag={partner_tag}",
}

# Public product page on each supplier's own site - what the admin opens to buy
# an item by hand. Shein resolves any slug in front of "-p-<goods_id>.html".
SUPPLIER_PRODUCT_URL_TEMPLATES = {
    ProductSource.shein: "https://us.shein.com/item-p-{external_id}.html",
    ProductSource.aliexpress: "https://www.aliexpress.com/item/{external_id}.html",
    ProductSource.amazon: "https://www.amazon.com/dp/{external_id}",
    ProductSource.ebay: "https://www.ebay.com/itm/{external_id}",
}

STRATEGY_API_PURCHASE = "api_purchase"
STRATEGY_AFFILIATE = "affiliate_redirect"
STRATEGY_MANUAL = "manual_notification"


def supplier_product_url(product: Product) -> str | None:
    template = SUPPLIER_PRODUCT_URL_TEMPLATES.get(product.source)
    return template.format(external_id=product.external_id) if template else None


class FulfillmentResult:
    def __init__(self, strategy: str, detail: str, succeeded: bool = True):
        self.strategy = strategy
        self.detail = detail
        # False only when the real dispatch attempt raised and this is the
        # manual-notification fallback - callers use this to decide whether the
        # item is safe to retry later (retrying a genuine api_purchase success
        # would re-place the order with the supplier).
        self.succeeded = succeeded

    @property
    def needs_manual_purchase(self) -> bool:
        return not (self.strategy == STRATEGY_API_PURCHASE and self.succeeded)


def apply_dispatch_result(order_item: OrderItem, result: FulfillmentResult) -> None:
    order_item.fulfillment_dispatched = result.succeeded
    order_item.fulfillment_strategy = result.strategy
    if not result.needs_manual_purchase and order_item.purchased_at is None:
        order_item.purchased_at = datetime.now(timezone.utc)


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


async def fulfill_paid_order(db: AsyncSession, order: Order, items: list[OrderItem] | None = None) -> list[dict]:
    """Dispatches every given item (default: all of the order's items) and
    returns a description of the ones a person still has to buy by hand, for the
    admin notification email. Caller commits."""
    manual_items: list[dict] = []
    for order_item in items if items is not None else order.items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        product = await db.get(Product, variant.product_id)
        result = await dispatch_order_item(db, product, order, order_item.quantity)
        apply_dispatch_result(order_item, result)
        if result.needs_manual_purchase:
            manual_items.append(
                {
                    "title": product.title,
                    "source": product.source.value,
                    "variant": " / ".join(filter(None, [variant.size, variant.color, variant.shade])),
                    "quantity": order_item.quantity,
                    "url": supplier_product_url(product),
                    "failed": not result.succeeded,
                }
            )
    return manual_items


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
        return FulfillmentResult(STRATEGY_API_PURCHASE, str(response))
    finally:
        await connector.aclose()


def _fulfill_via_affiliate_link(product: Product) -> FulfillmentResult:
    settings = get_settings()
    template = AFFILIATE_LINK_TEMPLATES[product.source]
    url = template.format(
        external_id=product.external_id,
        partner_tag=settings.AMAZON_PARTNER_TAG or "",
    )
    return FulfillmentResult(STRATEGY_AFFILIATE, url)


def _fulfill_manually(product: Product, order: Order) -> FulfillmentResult:
    url = supplier_product_url(product) or f"(producto propio, source={product.source.value})"
    detail = f"Compra manual pendiente para el pedido {order.id}: {url}"
    return FulfillmentResult(STRATEGY_MANUAL, detail)
