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
    shipping_address: dict | None = None,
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

    product_data_extra: dict = {}
    price_data_extra: dict = {}
    if settings.STRIPE_AUTOMATIC_TAX:
        # Stripe Tax computes sales tax from the customer's address. We already
        # collected the shipping address on our own checkout form, so it goes on
        # a Stripe Customer (the only way to pre-fill it into a Checkout Session)
        # and tax is calculated for the real ship-to state, not the card's billing one.
        customer = stripe.Customer.create(
            email=customer_email,
            name=(shipping_address or {}).get("full_name"),
            shipping=_stripe_shipping(shipping_address) if shipping_address else None,
        )
        kwargs["customer"] = customer.id
        kwargs["automatic_tax"] = {"enabled": True}
        kwargs["customer_update"] = {"address": "auto"}
        kwargs["billing_address_collection"] = "required"
        price_data_extra["tax_behavior"] = "exclusive"
        if settings.STRIPE_TAX_CODE:
            product_data_extra["tax_code"] = settings.STRIPE_TAX_CODE
    else:
        kwargs["customer_email"] = customer_email

    return stripe.checkout.Session.create(
        mode="payment",
        payment_method_types=["card"],
        line_items=[
            {
                "price_data": {
                    "currency": settings.STORE_CURRENCY.lower(),
                    "product_data": {"name": item["title"], **product_data_extra},
                    "unit_amount": int(item["unit_price"] * 100),
                    **price_data_extra,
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


def _stripe_shipping(address: dict) -> dict:
    return {
        "name": address.get("full_name") or "",
        "phone": address.get("phone"),
        "address": {
            "line1": address.get("address_line1"),
            "line2": address.get("address_line2"),
            "city": address.get("city"),
            "state": address.get("state"),
            "postal_code": address.get("postal_code"),
            "country": address.get("country"),
        },
    }


def refund_payment_intent(payment_intent_id: str, amount: Decimal | None = None) -> stripe.Refund:
    """Full refund when `amount` is None, otherwise a partial one (in store currency)."""
    _require_configured()
    kwargs: dict = {"payment_intent": payment_intent_id}
    if amount is not None:
        kwargs["amount"] = int((Decimal(str(amount)) * 100).quantize(Decimal("1")))
    return stripe.Refund.create(**kwargs)
