import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.order import OrderStatus


class ShippingAddress(BaseModel):
    full_name: str
    phone: str
    address_line1: str
    address_line2: str | None = None
    city: str
    state: str
    postal_code: str
    country: str


class CartItemIn(BaseModel):
    variant_id: uuid.UUID
    quantity: int = 1


class CheckoutIn(BaseModel):
    items: list[CartItemIn]
    shipping_address: ShippingAddress
    coupon_code: str | None = None
    guest_email: EmailStr | None = None


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    variant_id: uuid.UUID
    quantity: int
    unit_price: Decimal
    fulfillment_dispatched: bool
    fulfillment_strategy: str | None = None
    purchased_at: datetime | None = None
    supplier_order_id: str | None = None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID | None
    guest_email: str | None
    status: OrderStatus
    payment_method: str | None
    tracking_number: str | None
    total_amount: Decimal
    coupon_code: str | None
    discount_amount: Decimal | None
    tax_amount: Decimal | None = None
    refunded_amount: Decimal | None = None
    shipping_address: dict | None = None
    shipped_at: datetime | None = None
    delivered_at: datetime | None = None
    return_requested_at: datetime | None = None
    return_reason: str | None = None
    created_at: datetime
    items: list[OrderItemOut] = []


class CheckoutOut(BaseModel):
    order: OrderOut
    checkout_url: str


class ReturnRequestIn(BaseModel):
    reason: str = Field(min_length=5, max_length=2000)
