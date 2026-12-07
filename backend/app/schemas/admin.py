import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.coupon import CouponDiscountType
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
    image_urls: list[str] | None = None


class ProductBatchIn(BaseModel):
    """POST /admin/products/batch body. `category_id` is required (and only used)
    when action is "set_category"."""

    product_ids: list[uuid.UUID]
    action: Literal["activate", "deactivate", "delete", "set_category"]
    category_id: uuid.UUID | None = None


class ProductBatchResultOut(BaseModel):
    """Reports per-id outcomes instead of failing the whole batch: `not_found` ids
    simply didn't match a product, `blocked` ids matched a delete request but were
    skipped because they're referenced by order history."""

    updated: list[uuid.UUID]
    not_found: list[uuid.UUID]
    blocked: list[uuid.UUID]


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
    image_urls: list[str] | None = None


class ProductCreateIn(BaseModel):
    title: str
    description: str | None = None
    brand: str | None = None
    category_id: uuid.UUID | None = None
    variants: list[VariantCreateIn]


class CouponIn(BaseModel):
    code: str
    discount_type: CouponDiscountType
    discount_value: Decimal
    min_order_amount: Decimal | None = None
    max_uses: int | None = None
    expires_at: datetime | None = None
    is_active: bool = True


class CouponUpdateIn(BaseModel):
    discount_type: CouponDiscountType | None = None
    discount_value: Decimal | None = None
    min_order_amount: Decimal | None = None
    max_uses: int | None = None
    expires_at: datetime | None = None
    is_active: bool | None = None


class CouponOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    discount_type: CouponDiscountType
    discount_value: Decimal
    min_order_amount: Decimal | None
    max_uses: int | None
    used_count: int
    expires_at: datetime | None
    is_active: bool


class CsvImportRowError(BaseModel):
    row: int
    message: str


class CsvImportResultOut(BaseModel):
    created: int
    updated: int
    errors: list[CsvImportRowError]


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    admin_id: uuid.UUID
    action: str
    entity_type: str
    entity_id: str | None
    details: dict | None
    created_at: datetime


class RevenueByDayOut(BaseModel):
    date: str
    revenue: Decimal
    order_count: int


class TopProductOut(BaseModel):
    product_id: str
    title: str
    units_sold: int
    revenue: Decimal


class RevenueByCategoryOut(BaseModel):
    category: str
    revenue: Decimal


class DashboardSummaryOut(BaseModel):
    total_revenue: Decimal
    total_orders: int
    average_order_value: Decimal
    revenue_by_day: list[RevenueByDayOut]
    top_products: list[TopProductOut]
    revenue_by_category: list[RevenueByCategoryOut]


class AdminRefundIn(BaseModel):
    # None = refund everything still refundable.
    amount: Decimal | None = Field(default=None, gt=0)
    reason: str | None = None
    # Put the units back in stock (only makes sense if the goods came back / never left).
    restock: bool = False


class MarkPurchasedIn(BaseModel):
    supplier_order_id: str | None = Field(default=None, max_length=255)


class FulfillmentQueueItemOut(BaseModel):
    order_item_id: uuid.UUID
    order_id: uuid.UUID
    order_created_at: datetime
    order_status: OrderStatus
    product_id: uuid.UUID
    product_title: str
    source: str
    external_id: str
    supplier_url: str | None
    variant_label: str
    sku: str
    image_url: str | None
    quantity: int
    unit_price: Decimal
    cost_price: Decimal
    fulfillment_strategy: str | None
    dispatch_failed: bool
    shipping_address: dict


class CustomerOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str | None
    is_active: bool
    is_admin: bool
    is_verified: bool
    created_at: datetime
    order_count: int
    total_spent: Decimal


class CustomerUpdateIn(BaseModel):
    is_active: bool


class AdminReviewOut(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_title: str
    user_email: str
    author_name: str
    rating: int
    comment: str | None
    created_at: datetime


class NewsletterSubscriberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    source: str | None
    is_active: bool
    created_at: datetime
