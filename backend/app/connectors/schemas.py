from decimal import Decimal

from pydantic import BaseModel

from app.models.product import ProductSource


class NormalizedVariant(BaseModel):
    sku: str
    size: str | None = None
    color: str | None = None
    shade: str | None = None
    cost_price: Decimal
    currency: str = "USD"
    stock: int = 0
    image_url: str | None = None


class NormalizedProduct(BaseModel):
    external_id: str
    source: ProductSource
    title: str
    description: str | None = None
    brand: str | None = None
    category_path: list[str] = []
    variants: list[NormalizedVariant]
