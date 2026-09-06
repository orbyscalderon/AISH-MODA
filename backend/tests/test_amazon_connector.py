from decimal import Decimal

import pytest

from app.connectors.amazon import AmazonConnector

GET_ITEMS_RESPONSE = {
    "ItemsResult": {
        "Items": [
            {
                "ASIN": "B000PARENT",
                "ItemInfo": {
                    "Title": {"DisplayValue": "Vestido de noche elegante"},
                    "ByLineInfo": {"Brand": {"DisplayValue": "AbelinaModa"}},
                },
                "Offers": {"Listings": [{"Price": {"Amount": 39.99, "Currency": "USD"}}]},
                "Images": {"Primary": {"Large": {"URL": "https://example.com/parent.jpg"}}},
            }
        ]
    }
}

GET_VARIATIONS_RESPONSE = {
    "VariationsResult": {
        "Items": [
            {
                "ASIN": "B000CHILD1",
                "VariationAttributes": [{"Name": "Size", "Value": "S"}, {"Name": "Color", "Value": "Red"}],
                "Offers": {"Listings": [{"Price": {"Amount": 39.99, "Currency": "USD"}}]},
                "Images": {"Primary": {"Large": {"URL": "https://example.com/red-s.jpg"}}},
            },
            {
                "ASIN": "B000CHILD2",
                "VariationAttributes": [{"Name": "Size", "Value": "M"}, {"Name": "Color", "Value": "Blue"}],
                "Offers": {"Listings": [{"Price": {"Amount": 42.50, "Currency": "USD"}}]},
                "Images": {"Primary": {"Large": {"URL": "https://example.com/blue-m.jpg"}}},
            },
        ]
    }
}


@pytest.mark.asyncio
async def test_get_product_detail_expands_variation_family(monkeypatch):
    connector = AmazonConnector(credentials={"access_key": "AKIA", "secret_key": "secret", "partner_tag": "tag"})

    async def fake_signed_post(uri, target, payload):
        if "GetItems" in target:
            return GET_ITEMS_RESPONSE
        if "GetVariations" in target:
            return GET_VARIATIONS_RESPONSE
        raise AssertionError(f"unexpected target {target}")

    monkeypatch.setattr(connector, "_signed_post", fake_signed_post)

    product = await connector.get_product_detail("B000PARENT")

    assert product.title == "Vestido de noche elegante"
    assert product.brand == "AbelinaModa"
    assert len(product.variants) == 2

    red_small = next(v for v in product.variants if v.sku == "B000CHILD1")
    assert red_small.size == "S"
    assert red_small.color == "Red"
    assert red_small.cost_price == Decimal("39.99")

    blue_medium = next(v for v in product.variants if v.sku == "B000CHILD2")
    assert blue_medium.size == "M"
    assert blue_medium.color == "Blue"
    assert blue_medium.cost_price == Decimal("42.5")

    await connector.aclose()


@pytest.mark.asyncio
async def test_get_product_detail_falls_back_to_single_variant_when_no_family(monkeypatch):
    connector = AmazonConnector(credentials={"access_key": "AKIA", "secret_key": "secret", "partner_tag": "tag"})

    async def fake_signed_post(uri, target, payload):
        if "GetItems" in target:
            return GET_ITEMS_RESPONSE
        if "GetVariations" in target:
            return {"VariationsResult": {"Items": []}}
        raise AssertionError(f"unexpected target {target}")

    monkeypatch.setattr(connector, "_signed_post", fake_signed_post)

    product = await connector.get_product_detail("B000PARENT")

    assert len(product.variants) == 1
    assert product.variants[0].sku == "B000PARENT"
    assert product.variants[0].cost_price == Decimal("39.99")

    await connector.aclose()
