import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from app.models.product import ProductSource, ProductStatus


class ProductVariantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sku: str
    size: str | None
    color: str | None
    shade: str | None
    sale_price: Decimal
    stock: int
    image_url: str | None
    image_urls: list[str] | None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    external_id: str
    source: ProductSource
    title: str
    description: str | None
    brand: str | None
    category_id: uuid.UUID | None
    status: ProductStatus
    variants: list[ProductVariantOut] = []


class ProductListParams(BaseModel):
    q: str | None = None
    category_id: uuid.UUID | None = None
    brand: str | None = None
    size: str | None = None
    color: str | None = None
    source: ProductSource | None = None
    min_price: Decimal | None = None
    max_price: Decimal | None = None
    page: int = 1
    page_size: int = 24
