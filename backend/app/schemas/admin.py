import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from app.models.order import OrderStatus
from app.models.product import ProductSource, ProductStatus


class ImportProductIn(BaseModel):
    source: ProductSource
    external_id: str


class SearchResultOut(BaseModel):
    external_id: str
    source: ProductSource
    title: str
    brand: str | None
    image_url: str | None
    price: Decimal | None


class PricingRuleIn(BaseModel):
    category_id: uuid.UUID | None = None
    margin_percent: Decimal


class PricingRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category_id: uuid.UUID | None
    margin_percent: Decimal


class ApiSyncLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    provider: str
    action: str
    status: str
    message: str | None
    created_at: datetime


class AdminOrderUpdateIn(BaseModel):
    status: OrderStatus | None = None
    tracking_number: str | None = None


class ApiCredentialIn(BaseModel):
    provider: str
    payload: dict[str, str]


class ApiCredentialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    provider: str
    is_active: bool
    updated_at: datetime


class ProductUpdateIn(BaseModel):
    title: str | None = None
    description: str | None = None
    brand: str | None = None
    category_id: uuid.UUID | None = None
    status: ProductStatus | None = None


class VariantUpdateIn(BaseModel):
    size: str | None = None
    color: str | None = None
    shade: str | None = None
    sale_price: Decimal | None = None
    stock: int | None = None
    image_url: str | None = None


class CategoryIn(BaseModel):
    name: str
    slug: str | None = None
    parent_id: uuid.UUID | None = None


class CategoryUpdateIn(BaseModel):
    name: str | None = None
    parent_id: uuid.UUID | None = None


class VariantCreateIn(BaseModel):
    sku: str
    size: str | None = None
    color: str | None = None
    shade: str | None = None
    cost_price: Decimal
    sale_price: Decimal
    stock: int = 0
    image_url: str | None = None


class ProductCreateIn(BaseModel):
    title: str
    description: str | None = None
    brand: str | None = None
    category_id: uuid.UUID | None = None
    variants: list[VariantCreateIn]
