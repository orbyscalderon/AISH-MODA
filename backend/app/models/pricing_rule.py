import uuid

from sqlalchemy import ForeignKey, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.mixins import TimestampMixin


class PricingRule(Base, TimestampMixin):
    """A margin override. category_id NULL is the single global default rule."""

    __tablename__ = "pricing_rules"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    category_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"), unique=True)
    margin_percent: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False)
