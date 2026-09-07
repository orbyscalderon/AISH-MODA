import enum
import uuid

from sqlalchemy import JSON, Enum, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class ProductStatus(str, enum.Enum):
    active = "active"
    inactive = "inactive"
    out_of_stock = "out_of_stock"


class ProductSource(str, enum.Enum):
    aliexpress = "aliexpress"
    amazon = "amazon"
    shein = "shein"
    ebay = "ebay"
    manual = "manual"


class Product(Base, TimestampMixin):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("external_id", "source", name="uq_product_external_source"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    external_id: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    source: Mapped[ProductSource] = mapped_column(Enum(ProductSource), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    brand: Mapped[str | None] = mapped_column(String(255))
    category_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"))
    status: Mapped[ProductStatus] = mapped_column(Enum(ProductStatus), default=ProductStatus.active)

    category: Mapped["Category | None"] = relationship()
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )


class ProductVariant(Base, TimestampMixin):
    __tablename__ = "product_variants"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"), nullable=False)
    sku: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    size: Mapped[str | None] = mapped_column(String(50))
    color: Mapped[str | None] = mapped_column(String(50))
    shade: Mapped[str | None] = mapped_column(String(50))
    cost_price: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    sale_price: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    image_url: Mapped[str | None] = mapped_column(String(1000))
    # Full gallery, including image_url as its first entry when populated - kept
    # separate (rather than replacing image_url) so every existing caller that
    # only cares about "the" image keeps working unchanged.
    image_urls: Mapped[list[str] | None] = mapped_column(JSON)

    product: Mapped["Product"] = relationship(back_populates="variants")
