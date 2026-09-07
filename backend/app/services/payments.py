import uuid
from decimal import Decimal

import stripe

from app.core.config import get_settings

settings = get_settings()
stripe.api_key = settings.STRIPE_SECRET_KEY


class StripeNotConfigured(Exception):
    pass


def _require_configured() -> None:
    if not settings.STRIPE_SECRET_KEY:
        raise StripeNotConfigured(
            "STRIPE_SECRET_KEY is not set - configure it in .env before accepting real payments"
        )


def create_checkout_session(
    order_id: uuid.UUID,
    line_items: list[dict],
    customer_email: str,
    discount_amount: Decimal | None = None,
) -> stripe.checkout.Session:
    """`line_items`: [{"title": str, "unit_price": Decimal, "quantity": int}, ...].
    Amounts are sent to Stripe in cents, per their API's convention.

    `discount_amount`, if given, becomes a one-time Stripe Coupon applied to this
    session - Stripe's `discounts` param needs a real Coupon object server-side
    (a negative price_data.unit_amount isn't allowed), so one is created fresh for
    each checkout rather than reusing a shared Stripe coupon."""
    _require_configured()

    kwargs: dict = {}
    if discount_amount and discount_amount > 0:
        stripe_coupon = stripe.Coupon.create(
            amount_off=int(discount_amount * 100),
            currency=settings.STORE_CURRENCY.lower(),
            duration="once",
        )
        kwargs["discounts"] = [{"coupon": stripe_coupon.id}]

    return stripe.checkout.Session.create(
        mode="payment",
        payment_method_types=["card"],
        customer_email=customer_email,
        line_items=[
            {
                "price_data": {
                    "currency": settings.STORE_CURRENCY.lower(),
                    "product_data": {"name": item["title"]},
                    "unit_amount": int(item["unit_price"] * 100),
                },
                "quantity": item["quantity"],
            }
            for item in line_items
        ],
        metadata={"order_id": str(order_id)},
        success_url=f"{settings.FRONTEND_URL}/order-confirmation/{order_id}?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{settings.FRONTEND_URL}/checkout?canceled=1",
        **kwargs,
    )


def verify_webhook_event(payload: bytes, signature_header: str) -> stripe.Event:
    _require_configured()
    if not settings.STRIPE_WEBHOOK_SECRET:
        raise StripeNotConfigured("STRIPE_WEBHOOK_SECRET is not set - required to verify webhook signatures")

    return stripe.Webhook.construct_event(payload, signature_header, settings.STRIPE_WEBHOOK_SECRET)


def refund_payment_intent(payment_intent_id: str) -> stripe.Refund:
    _require_configured()
    return stripe.Refund.create(payment_intent=payment_intent_id)
