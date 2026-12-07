import enum
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Enum, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class OrderStatus(str, enum.Enum):
    pending = "pending"
    paid = "paid"
    processing = "processing"
    shipped = "shipped"
    delivered = "delivered"
    cancelled = "cancelled"


class Order(Base, TimestampMixin):
    __tablename__ = "orders"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Null for a guest checkout - exactly one of user_id/guest_email is set, enforced
    # in the checkout endpoint (not a DB constraint, to keep this portable across dialects).
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    guest_email: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[OrderStatus] = mapped_column(Enum(OrderStatus), default=OrderStatus.pending)
    payment_method: Mapped[str | None] = mapped_column(String(100))
    shipping_address: Mapped[dict] = mapped_column(JSON, nullable=False)
    tracking_number: Mapped[str | None] = mapped_column(String(255))
    total_amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    # Correlates this order to its Stripe Checkout Session so the webhook handler
    # can find it again (checkout.session.completed/.expired only carry the session id).
    stripe_checkout_session_id: Mapped[str | None] = mapped_column(String(255), unique=True, index=True)
    # Captured from the webhook once payment succeeds; needed to issue a refund
    # if the customer cancels a paid order (Stripe refunds are keyed off this, not the session).
    stripe_payment_intent_id: Mapped[str | None] = mapped_column(String(255))
    coupon_code: Mapped[str | None] = mapped_column(String(50))
    discount_amount: Mapped[float | None] = mapped_column(Numeric(10, 2))
    # Sales tax Stripe Tax added on top of total_amount (total_amount itself stays
    # pre-tax so revenue figures in the dashboard aren't inflated by tax collected
    # on behalf of the states). What the customer actually paid = total + tax.
    tax_amount: Mapped[float | None] = mapped_column(Numeric(10, 2))
    # Running total of every refund issued (customer cancellation or admin refund).
    refunded_amount: Mapped[float | None] = mapped_column(Numeric(10, 2))
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Customer asked to return a delivered order; the admin resolves it with a refund.
    return_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    return_reason: Mapped[str | None] = mapped_column(Text)

    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base, TimestampMixin):
    __tablename__ = "order_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), nullable=False)
    variant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_variants.id"), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    unit_price: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    # True only once a fulfillment attempt actually completed without error (see
    # app/services/fulfillment.py). Admin's "retry fulfillment" only touches items
    # still False, so it can never re-place a supplier order that already succeeded.
    fulfillment_dispatched: Mapped[bool] = mapped_column(Boolean, default=False)
    # How the last dispatch was routed: api_purchase / affiliate_redirect /
    # manual_notification. Anything but a successful api_purchase means a person
    # still has to buy it from the supplier - see the admin fulfillment queue.
    fulfillment_strategy: Mapped[str | None] = mapped_column(String(50))
    # Set when the item has really been bought from the supplier: automatically for
    # a successful API purchase, by the admin ("mark purchased") for everything else.
    purchased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    supplier_order_id: Mapped[str | None] = mapped_column(String(255))

    order: Mapped["Order"] = relationship(back_populates="items")
    variant: Mapped["ProductVariant"] = relationship()
