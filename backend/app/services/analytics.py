from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.order import Order, OrderStatus
from app.models.product import Product, ProductVariant
from app.schemas.admin import DashboardSummaryOut, RevenueByCategoryOut, RevenueByDayOut, TopProductOut

# Orders that represent real, confirmed revenue - `pending` never got paid, and
# `cancelled` had its stock/money returned, so neither belongs in "sales".
CONFIRMED_STATUSES = (OrderStatus.paid, OrderStatus.processing, OrderStatus.shipped, OrderStatus.delivered)


async def get_sales_summary(db: AsyncSession, days: int = 30) -> DashboardSummaryOut:
    """Aggregates in Python rather than SQL (date_trunc, etc.) on purpose - this
    stays portable across Postgres/SQLite (tests) with one code path, and at the
    order volume a new store has this is not a meaningful cost. Revisit with a
    real SQL rollup if/when order volume makes that matter."""
    since = datetime.now(timezone.utc) - timedelta(days=days)

    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.status.in_(CONFIRMED_STATUSES), Order.created_at >= since)
    )
    orders = (await db.scalars(stmt)).all()

    revenue_by_day: dict[str, dict] = {}
    total_revenue = Decimal("0")

    for order in orders:
        day_key = order.created_at.date().isoformat()
        bucket = revenue_by_day.setdefault(day_key, {"date": day_key, "revenue": Decimal("0"), "order_count": 0})
        bucket["revenue"] += Decimal(str(order.total_amount))
        bucket["order_count"] += 1
        total_revenue += Decimal(str(order.total_amount))

    variant_ids = {item.variant_id for order in orders for item in order.items}
    variants: dict = {}
    if variant_ids:
        v_stmt = (
            select(ProductVariant)
            .options(selectinload(ProductVariant.product).selectinload(Product.category))
            .where(ProductVariant.id.in_(variant_ids))
        )
        variants = {v.id: v for v in (await db.scalars(v_stmt)).all()}

    product_stats: dict = {}
    category_stats: dict[str, Decimal] = {}

    for order in orders:
        for item in order.items:
            variant = variants.get(item.variant_id)
            if not variant:
                continue
            product = variant.product
            item_revenue = Decimal(str(item.unit_price)) * item.quantity

            stats = product_stats.setdefault(
                product.id, {"product_id": str(product.id), "title": product.title, "units_sold": 0, "revenue": Decimal("0")}
            )
            stats["units_sold"] += item.quantity
            stats["revenue"] += item_revenue

            category_name = product.category.name if product.category else "Sin categoría"
            category_stats[category_name] = category_stats.get(category_name, Decimal("0")) + item_revenue

    total_orders = len(orders)
    average_order_value = (
        (total_revenue / total_orders).quantize(Decimal("0.01")) if total_orders else Decimal("0.00")
    )

    return DashboardSummaryOut(
        total_revenue=total_revenue.quantize(Decimal("0.01")),
        total_orders=total_orders,
        average_order_value=average_order_value,
        revenue_by_day=[
            RevenueByDayOut(date=d["date"], revenue=d["revenue"].quantize(Decimal("0.01")), order_count=d["order_count"])
            for d in sorted(revenue_by_day.values(), key=lambda d: d["date"])
        ],
        top_products=[
            TopProductOut(
                product_id=p["product_id"], title=p["title"], units_sold=p["units_sold"],
                revenue=p["revenue"].quantize(Decimal("0.01")),
            )
            for p in sorted(product_stats.values(), key=lambda p: p["revenue"], reverse=True)[:10]
        ],
        revenue_by_category=[
            RevenueByCategoryOut(category=name, revenue=revenue.quantize(Decimal("0.01")))
            for name, revenue in sorted(category_stats.items(), key=lambda kv: kv[1], reverse=True)
        ],
    )
