"""Loads demo categories/products/variants so the storefront isn't empty in local
dev - bypasses the external APIs entirely (no provider credentials needed).

Usage (inside the backend container or venv):
    python -m scripts.seed_demo_data
"""

import asyncio
from decimal import Decimal

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.category import Category
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant
from app.services.catalog import slugify

DEMO_CATALOG = [
    {
        "category_path": ["Moda Femenina", "Vestidos", "Vestidos de Noche"],
        "source": ProductSource.aliexpress,
        "external_id": "demo-vestido-noche-1",
        "title": "Vestido de noche elegante con lentejuelas",
        "description": "Vestido largo ideal para eventos formales, tela con brillo sutil.",
        "brand": "AbelinaModa",
        "variants": [
            {"sku": "demo-vnoche-1-s-negro", "size": "S", "color": "Negro", "cost": "18.00", "stock": 12},
            {"sku": "demo-vnoche-1-m-negro", "size": "M", "color": "Negro", "cost": "18.00", "stock": 8},
            {"sku": "demo-vnoche-1-m-rojo", "size": "M", "color": "Rojo", "cost": "19.50", "stock": 5},
        ],
    },
    {
        "category_path": ["Moda Femenina", "Vestidos", "Vestidos Casuales"],
        "source": ProductSource.shein,
        "external_id": "demo-vestido-casual-1",
        "title": "Vestido midi floral de manga corta",
        "description": "Vestido ligero de algodón, perfecto para el día a día.",
        "brand": "SheinBasics",
        "variants": [
            {"sku": "demo-vcasual-1-s-floral", "size": "S", "color": "Floral", "cost": "9.00", "stock": 20},
            {"sku": "demo-vcasual-1-l-floral", "size": "L", "color": "Floral", "cost": "9.00", "stock": 15},
        ],
    },
    {
        "category_path": ["Belleza", "Maquillaje", "Labiales"],
        "source": ProductSource.amazon,
        "external_id": "demo-labial-1",
        "title": "Labial mate de larga duración",
        "description": "Fórmula mate resistente a transferencia, dura hasta 8 horas.",
        "brand": "GlowUp",
        "variants": [
            {"sku": "demo-labial-1-rojo", "shade": "Rojo Clásico", "cost": "6.50", "stock": 30},
            {"sku": "demo-labial-1-nude", "shade": "Nude Rosado", "cost": "6.50", "stock": 25},
            {"sku": "demo-labial-1-vino", "shade": "Vino Tinto", "cost": "6.50", "stock": 0},
        ],
    },
    {
        "category_path": ["Accesorios", "Bolsos"],
        "source": ProductSource.ebay,
        "external_id": "demo-bolso-1",
        "title": "Bolso de mano tipo sobre con cadena",
        "description": "Bolso compacto de noche, cadena dorada desmontable.",
        "brand": "UrbanStyle",
        "variants": [
            {"sku": "demo-bolso-1-negro", "color": "Negro", "cost": "14.00", "stock": 10},
            {"sku": "demo-bolso-1-dorado", "color": "Dorado", "cost": "15.00", "stock": 6},
        ],
    },
]


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        for entry in DEMO_CATALOG:
            parent: Category | None = None
            for name in entry["category_path"]:
                slug = f"{parent.slug}-{slugify(name)}" if parent else slugify(name)
                category = await db.scalar(select(Category).where(Category.slug == slug))
                if not category:
                    category = Category(name=name, slug=slug, parent_id=parent.id if parent else None)
                    db.add(category)
                    await db.flush()
                parent = category

            existing = await db.scalar(
                select(Product).where(
                    Product.external_id == entry["external_id"], Product.source == entry["source"]
                )
            )
            if existing:
                print(f"skip (already seeded): {entry['title']}")
                continue

            product = Product(
                external_id=entry["external_id"],
                source=entry["source"],
                title=entry["title"],
                description=entry["description"],
                brand=entry["brand"],
                category_id=parent.id if parent else None,
                status=ProductStatus.active,
            )
            db.add(product)
            await db.flush()

            for v in entry["variants"]:
                cost = Decimal(v["cost"])
                db.add(
                    ProductVariant(
                        product_id=product.id,
                        sku=v["sku"],
                        size=v.get("size"),
                        color=v.get("color"),
                        shade=v.get("shade"),
                        cost_price=cost,
                        sale_price=(cost * Decimal("1.30")).quantize(Decimal("0.01")),
                        stock=v["stock"],
                        image_url=None,
                    )
                )
            print(f"seeded: {entry['title']} ({len(entry['variants'])} variants)")

        await db.commit()
    print("Demo data ready.")


if __name__ == "__main__":
    asyncio.run(seed())
