import uuid

from pydantic import BaseModel

from app.schemas.product import ProductOut


class WishlistOut(BaseModel):
    items: list[ProductOut]


class WishlistAddOut(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
