from datetime import date
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_db
from app.models.category import Category
from app.models.product import Product, ProductStatus

router = APIRouter()
settings = get_settings()

# Static routes worth listing beyond the catalog - kept in sync by hand since
# there are only a handful (the product list below is what actually needs to
# stay dynamic, since it changes constantly as the catalog is imported/updated).
STATIC_ENTRIES = [
    ("/", "daily", "1.0"),
    ("/login", "monthly", "0.3"),
    ("/register", "monthly", "0.3"),
    ("/shipping", "monthly", "0.4"),
    ("/size-guide", "monthly", "0.4"),
    ("/returns", "monthly", "0.4"),
    ("/faq", "monthly", "0.4"),
    ("/contact", "yearly", "0.3"),
    ("/terms", "yearly", "0.2"),
    ("/privacy", "yearly", "0.2"),
]


@router.get("/sitemap.xml")
async def sitemap(db: AsyncSession = Depends(get_db)) -> Response:
    """Regenerated on every request rather than cached/static, since the catalog
    changes constantly via provider sync - correctness over a few ms of latency
    here. Proxied to the storefront's own domain via frontend/public/_redirects
    (search engines expect sitemap.xml at the site root being indexed, not the
    API's domain)."""
    base_url = settings.FRONTEND_URL.rstrip("/")
    today = date.today().isoformat()

    urls = [f"{base_url}{path}" for path, _, _ in STATIC_ENTRIES]
    freqs = [freq for _, freq, _ in STATIC_ENTRIES]
    priorities = [pr for _, _, pr in STATIC_ENTRIES]
    lastmods = [today] * len(STATIC_ENTRIES)

    for (slug,) in await db.execute(select(Category.slug)):
        urls.append(f"{base_url}/category/{slug}")
        freqs.append("daily")
        priorities.append("0.9")
        lastmods.append(today)

    stmt = select(Product.id, Product.updated_at).where(Product.status == ProductStatus.active)
    for product_id, updated_at in await db.execute(stmt):
        urls.append(f"{base_url}/product/{product_id}")
        freqs.append("weekly")
        priorities.append("0.8")
        lastmods.append(updated_at.date().isoformat())

    body_entries = "".join(
        f"<url><loc>{escape(url)}</loc><lastmod>{lastmod}</lastmod>"
        f"<changefreq>{freq}</changefreq><priority>{priority}</priority></url>"
        for url, lastmod, freq, priority in zip(urls, lastmods, freqs, priorities)
    )
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body_entries}</urlset>'

    return Response(content=xml, media_type="application/xml")
