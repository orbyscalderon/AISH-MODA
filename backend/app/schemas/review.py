import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = None


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    user_id: uuid.UUID
    # Never the raw email - full_name if the reviewer set one, otherwise a
    # generic label, so a public review never leaks someone's email address.
    author_name: str
    rating: int
    comment: str | None
    created_at: datetime


class ReviewSummaryOut(BaseModel):
    average_rating: float | None
    review_count: int
    reviews: list[ReviewOut]
