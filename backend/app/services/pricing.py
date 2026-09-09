import uuid
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.pricing_rule import PricingRule
from app.models.product import ProductSource

settings = get_settings()


async def get_margin_percent(
    db: AsyncSession, category_id: uuid.UUID | None, source: ProductSource | None = None
) -> Decimal:
    """Category-specific margin if an admin has set one, else the global rule,
    else the plain env default. `source` isn't used for margin (Shein's
    per-order economics are handled via get_shipping_cost's real free-shipping
    threshold instead), but is accepted here so callers have one place to pass
    it if a source-specific margin rule is ever needed."""
    if category_id is not None:
        rule = await db.scalar(select(PricingRule).where(PricingRule.category_id == category_id))
        if rule:
            return Decimal(str(rule.margin_percent))

    global_rule = await db.scalar(select(PricingRule).where(PricingRule.category_id.is_(None)))
    if global_rule:
        return Decimal(str(global_rule.margin_percent))

    return Decimal(str(settings.DEFAULT_MARGIN_PERCENT))


def get_shipping_cost(source: ProductSource, cost_price: Decimal) -> Decimal:
    """Real shein.com checkout economics: standard shipping is free once the
    order reaches SHEIN_FREE_SHIPPING_THRESHOLD, otherwise it costs
    SHEIN_STANDARD_SHIPPING_COST - confirmed against a real shein.com shipping
    quote (2026-09), not assumed. Every other source keeps the flat
    DEFAULT_SHIPPING_COST (0 unless configured otherwise) since Shein is the
    only one fulfilled by a manual purchase with no shipping-cost API."""
    if source == ProductSource.shein:
        if cost_price >= Decimal(str(settings.SHEIN_FREE_SHIPPING_THRESHOLD)):
            return Decimal("0.00")
        return Decimal(str(settings.SHEIN_STANDARD_SHIPPING_COST))
    return Decimal(str(settings.DEFAULT_SHIPPING_COST))


def compute_sale_price(
    cost_price: Decimal,
    margin_percent: Decimal | None = None,
    shipping_cost: Decimal | None = None,
    tax_percent: Decimal | None = None,
) -> Decimal:
    """Precio Venta = (Precio API x Margen%) + Costo Envio Estandar + Impuestos"""
    margin_percent = margin_percent if margin_percent is not None else Decimal(str(settings.DEFAULT_MARGIN_PERCENT))
    shipping_cost = shipping_cost if shipping_cost is not None else Decimal(str(settings.DEFAULT_SHIPPING_COST))
    tax_percent = tax_percent if tax_percent is not None else Decimal(str(settings.DEFAULT_TAX_PERCENT))

    price_with_margin = cost_price * (Decimal("1") + margin_percent / Decimal("100"))
    price_with_shipping = price_with_margin + shipping_cost
    final_price = price_with_shipping * (Decimal("1") + tax_percent / Decimal("100"))

    return final_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
