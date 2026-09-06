from decimal import Decimal

from app.services.pricing import compute_sale_price


def test_compute_sale_price_applies_margin_shipping_and_tax():
    price = compute_sale_price(
        cost_price=Decimal("10.00"),
        margin_percent=Decimal("30"),
        shipping_cost=Decimal("2.00"),
        tax_percent=Decimal("10"),
    )
    # (10 * 1.30) + 2 = 15.00 ; 15.00 * 1.10 = 16.50
    assert price == Decimal("16.50")


def test_compute_sale_price_uses_defaults_when_omitted():
    price = compute_sale_price(cost_price=Decimal("10.00"))
    assert price > Decimal("10.00")
