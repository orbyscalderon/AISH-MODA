from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.db.session import get_db
from app.models.newsletter import NewsletterSubscriber

router = APIRouter()

MESSAGE = "¡Listo! Te avisaremos de novedades y ofertas."


class NewsletterIn(BaseModel):
    email: EmailStr
    source: str | None = Field(default=None, max_length=50)
    # Honeypot: hidden in the storefront form, so only bots fill it in.
    website: str | None = None


@router.post("", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("5/minute")
async def subscribe(request: Request, payload: NewsletterIn, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    # Same answer whether new, existing or bot: never reveal who is subscribed.
    if payload.website:
        return {"message": MESSAGE}
    email = payload.email.lower()
    subscriber = await db.scalar(select(NewsletterSubscriber).where(NewsletterSubscriber.email == email))
    if subscriber:
        subscriber.is_active = True
    else:
        db.add(NewsletterSubscriber(email=email, source=payload.source or "footer"))
    await db.commit()
    return {"message": MESSAGE}
