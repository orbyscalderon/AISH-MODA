import uuid

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship, selectinload

from app.db.base import Base
from app.models.mixins import TimestampMixin

# Categories rarely nest more than 3-4 levels deep in a fashion catalog (e.g.
# Moda Femenina > Vestidos > Vestidos de Noche); eager-loading a fixed number of
# levels up front avoids an async lazy-load crash when CategoryOut recurses into
# nested `children` outside of any awaited query. lazy="selectin" as a relationship
# default does NOT auto-cascade like this - it still requires an explicit .options()
# chain per query, hence this helper.
CATEGORY_TREE_DEPTH = 4


def category_tree_options():
    opt = selectinload(Category.children)
    for _ in range(CATEGORY_TREE_DEPTH - 1):
        opt = opt.selectinload(Category.children)
    return opt


class Category(Base, TimestampMixin):
    __tablename__ = "categories"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"))

    parent: Mapped["Category | None"] = relationship(remote_side="Category.id", back_populates="children")
    children: Mapped[list["Category"]] = relationship(back_populates="parent")
