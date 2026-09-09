from decimal import Decimal

from app.connectors.normalizer import normalize_otapi_shein_detail, normalize_otapi_shein_search_item
from app.models.product import ProductSource

# Shapes below are trimmed from real live responses captured against the Otapi
# Shein API on RapidAPI (BatchSearchItemsFrame / BatchGetItemFullInfo) - not
# guessed, since a previous placeholder connector shipped without ever being
# checked against a real listing and silently didn't work.

SEARCH_ITEM = {
    "Id": "sh-21179327",
    "Title": "Sweetina Ruched Asymmetrical Hem Tube Dress",
    "BrandName": "Sweetina",
    "MainPictureUrl": "https://img.ltwebstatic.com/images3_pi/2023/08/10/cd/dress.webp",
    "MasterQuantity": 20,
    "Price": {
        "ConvertedPriceList": {
            "Internal": {"Price": 15.0, "Sign": "$", "Code": "USD"},
        },
    },
}

DETAIL_ITEM = {
    "Id": "sh-21179327",
    "Title": "Sweetina Ruched Asymmetrical Hem Tube Dress",
    "BrandName": "Sweetina",
    "MainPictureUrl": "https://img.ltwebstatic.com/images3_pi/2023/08/10/cd/dress.webp",
    "MasterQuantity": 80,
    "Price": {"ConvertedPriceList": {"Internal": {"Price": 15.0, "Sign": "$", "Code": "USD"}}},
    "Pictures": [
        {"Url": "https://img.example.com/1.webp", "Large": {"Url": "https://img.example.com/1_large.webp"}, "IsMain": False},
        {"Url": "https://img.example.com/2.webp", "Large": {"Url": "https://img.example.com/2_large.webp"}, "IsMain": True},
        {"Url": "https://img.example.com/3.webp", "IsMain": False},
    ],
    "Attributes": [
        {"Pid": "87", "Vid": "568", "PropertyName": "Size", "Value": "S", "IsConfigurator": True},
        {"Pid": "87", "Vid": "417", "PropertyName": "Size", "Value": "M", "IsConfigurator": True},
        {"Pid": "12", "Vid": "901", "PropertyName": "Color", "Value": "Black", "IsConfigurator": True},
        # A non-configurator attribute shouldn't be mistaken for a size/color option.
        {"Pid": "5", "Vid": "1", "PropertyName": "Material", "Value": "Cotton", "IsConfigurator": False},
    ],
    "ConfiguredItems": [
        {
            "Id": "I7115h2iu0l4",
            "Quantity": 20,
            "Configurators": [{"Pid": "87", "Vid": "568"}, {"Pid": "12", "Vid": "901"}],
            "Price": {"ConvertedPriceList": {"Internal": {"Price": 15.0, "Sign": "$", "Code": "USD"}}},
        },
        {
            "Id": "I7115h2iwez1",
            "Quantity": 15,
            "Configurators": [{"Pid": "87", "Vid": "417"}, {"Pid": "12", "Vid": "901"}],
            "Price": {"ConvertedPriceList": {"Internal": {"Price": 16.5, "Sign": "$", "Code": "USD"}}},
        },
    ],
}


def test_normalize_search_item():
    product = normalize_otapi_shein_search_item(SEARCH_ITEM)

    assert product.external_id == "sh-21179327"
    assert product.source == ProductSource.shein
    assert product.title == "Sweetina Ruched Asymmetrical Hem Tube Dress"
    assert product.brand == "Sweetina"
    assert len(product.variants) == 1
    assert product.variants[0].cost_price == Decimal("15.0")
    assert product.variants[0].currency == "USD"
    assert product.variants[0].stock == 20
    assert product.variants[0].image_url == SEARCH_ITEM["MainPictureUrl"]


def test_normalize_detail_resolves_configurator_size_and_color():
    product = normalize_otapi_shein_detail(DETAIL_ITEM)

    assert product.external_id == "sh-21179327"
    assert product.brand == "Sweetina"
    assert len(product.variants) == 2

    small = next(v for v in product.variants if v.sku == "I7115h2iu0l4")
    assert small.size == "S"
    assert small.color == "Black"
    assert small.cost_price == Decimal("15.0")
    assert small.stock == 20

    medium = next(v for v in product.variants if v.sku == "I7115h2iwez1")
    assert medium.size == "M"
    assert medium.color == "Black"
    assert medium.cost_price == Decimal("16.5")
    assert medium.stock == 15

    # Gallery: main photo first (Large.Url preferred), then the rest in order;
    # every variant shares it since Shein's response has no per-SKU photos.
    assert small.image_urls == [
        "https://img.example.com/2_large.webp",
        "https://img.example.com/1_large.webp",
        "https://img.example.com/3.webp",
    ]
    assert medium.image_urls == small.image_urls


def test_normalize_detail_falls_back_to_single_variant_when_no_configured_items():
    raw = {**DETAIL_ITEM, "ConfiguredItems": []}
    product = normalize_otapi_shein_detail(raw)

    assert len(product.variants) == 1
    assert product.variants[0].sku == "sh-21179327"
    assert product.variants[0].stock == 80
    assert product.variants[0].cost_price == Decimal("15.0")
