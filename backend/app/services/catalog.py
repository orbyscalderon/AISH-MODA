import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings
from app.models.category import Category
from app.models.product import Product, ProductVariant
from app.services.currency import convert
from app.services.pricing import compute_sale_price, get_margin_percent, get_shipping_cost

settings = get_settings()


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


async def resolve_category(db: AsyncSession, category_path: list[str]) -> Category | None:
    """Finds or creates the category chain (e.g. Moda Femenina > Vestidos > Vestidos de Noche)."""
    parent: Category | None = None
    for name in category_path:
        slug = f"{parent.slug}-{slugify(name)}" if parent else slugify(name)
        category = await db.scalar(select(Category).where(Category.slug == slug))
        if not category:
            category = Category(name=name, slug=slug, parent_id=parent.id if parent else None)
            db.add(category)
            await db.flush()
        parent = category
    return parent


async def upsert_product(db: AsyncSession, normalized: NormalizedProduct) -> Product:
    stmt = select(Product).where(
        Product.external_id == normalized.external_id, Product.source == normalized.source
    )
    product = await db.scalar(stmt)
    category = await resolve_category(db, normalized.category_path) if normalized.category_path else None

    if not product:
        product = Product(
            external_id=normalized.external_id,
            source=normalized.source,
            title=normalized.title,
            description=normalized.description,
            brand=normalized.brand,
            category_id=category.id if category else None,
        )
        db.add(product)
        await db.flush()
    else:
        product.title = normalized.title
        product.description = normalized.description
        product.brand = normalized.brand
        if category:
            product.category_id = category.id

    margin_percent = await get_margin_percent(db, product.category_id, normalized.source)

    existing_variants = {
        v.sku: v
        for v in (
            await db.scalars(select(ProductVariant).where(ProductVariant.product_id == product.id))
        ).all()
    }

    for normalized_variant in normalized.variants:
        # Homologa el costo del proveedor (en su moneda de origen) a la moneda base
        # de la tienda antes de aplicar margen, para que AliExpress/Amazon/RapidAPI
        # sean comparables entre si sin importar en que moneda coticen.
        cost_price = await convert(
            normalized_variant.cost_price, normalized_variant.currency, settings.BASE_CURRENCY
        )
        shipping_cost = get_shipping_cost(normalized.source, cost_price)
        sale_price = compute_sale_price(cost_price, margin_percent=margin_percent, shipping_cost=shipping_cost)
        variant = existing_variants.get(normalized_variant.sku)
        if variant:
            variant.cost_price = cost_price
            variant.sale_price = sale_price
            variant.stock = normalized_variant.stock
            variant.image_url = normalized_variant.image_url
            variant.image_urls = normalized_variant.image_urls
        else:
            db.add(
                ProductVariant(
                    product_id=product.id,
                    sku=normalized_variant.sku,
                    size=normalized_variant.size,
                    color=normalized_variant.color,
                    shade=normalized_variant.shade,
                    cost_price=cost_price,
                    sale_price=sale_price,
                    stock=normalized_variant.stock,
                    image_url=normalized_variant.image_url,
                    image_urls=normalized_variant.image_urls,
                )
            )

    return product
