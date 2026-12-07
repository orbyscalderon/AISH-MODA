from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field

from app.core.rate_limit import limiter
from app.services.email import send_contact_message_email

router = APIRouter()


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    order_ref: str | None = Field(default=None, max_length=64)
    message: str = Field(min_length=10, max_length=5000)
    # Honeypot: hidden in the storefront form, so only bots fill it in.
    website: str | None = None


@router.post("", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("3/minute")
async def send_contact_message(request: Request, payload: ContactIn) -> dict[str, str]:
    message = "Gracias, recibimos tu mensaje. Te responderemos por correo pronto."
    if payload.website:
        return {"message": message}  # silently drop bot submissions
    try:
        await send_contact_message_email(payload.name, payload.email, payload.order_ref, payload.message)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="No pudimos enviar tu mensaje. Escríbenos directamente por correo.",
        ) from exc
    return {"message": message}
