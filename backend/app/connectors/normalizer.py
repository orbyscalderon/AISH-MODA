from decimal import Decimal
from typing import Any

from app.connectors.schemas import NormalizedProduct, NormalizedVariant
from app.models.product import ProductSource


def normalize_aliexpress(raw: dict[str, Any]) -> NormalizedProduct:
    # The affiliate API returns target_sale_price in target_sale_price_currency
    # (driven by the ship-to-country param on the search/detail call); app_sale_price
    # falls back to the seller's native currency (usually USD for this gateway).
    currency = raw.get("target_sale_price_currency", "USD")
    skus = raw.get("ae_item_sku_info_dtos", {}).get("ae_item_sku_info_d_t_o") or [
        {
            "sku_id": raw["product_id"],
            "sku_attr": "",
            "sku_price": raw.get("target_sale_price", raw.get("app_sale_price", 0)),
            "sku_stock": raw.get("sku_stock", 0),
            "sku_image": raw.get("product_main_image_url"),
        }
    ]
    variants = [
        NormalizedVariant(
            sku=str(sku["sku_id"]),
            size=_extract_attr(sku.get("sku_attr", ""), "size"),
            color=_extract_attr(sku.get("sku_attr", ""), "color"),
            cost_price=Decimal(str(sku.get("sku_price", 0))),
            currency=currency,
            stock=int(sku.get("sku_stock", 0)),
            image_url=sku.get("sku_image") or raw.get("product_main_image_url"),
        )
        for sku in skus
    ]
    return NormalizedProduct(
        external_id=str(raw["product_id"]),
        source=ProductSource.aliexpress,
        title=raw.get("product_title", ""),
        description=raw.get("product_detail_url"),
        brand=raw.get("brand_name"),
        category_path=[raw["first_level_category_name"]] if raw.get("first_level_category_name") else [],
        variants=variants,
    )


def normalize_amazon(raw: dict[str, Any]) -> NormalizedProduct:
    attributes = raw.get("attributes", {})

    if "variants" in raw:
        # A full variation family (multiple sibling ASINs - sizes/colors), fetched
        # via GetVariations. Same "variants" convention as normalize_rapidapi_fashion.
        variants = [
            NormalizedVariant(
                sku=str(v.get("sku", "")),
                size=v.get("size"),
                color=v.get("color"),
                cost_price=Decimal(str(v.get("price", 0))),
                currency=v.get("currency", "USD"),
                stock=int(v.get("stock", 0)),
                image_url=v.get("image"),
            )
            for v in raw["variants"]
        ]
    else:
        # A single ASIN with no variation family - one NormalizedVariant, priced
        # straight off its own Offers.Listings.
        offers = raw.get("offers", [{}])
        images = raw.get("images", [])
        variants = [
            NormalizedVariant(
                sku=raw.get("asin", ""),
                size=attributes.get("size"),
                color=attributes.get("color"),
                cost_price=Decimal(str(offers[0].get("price", 0))),
                currency=offers[0].get("currency", "USD"),
                stock=100 if offers[0].get("availability") == "InStock" else 0,
                image_url=images[0] if images else None,
            )
        ]

    return NormalizedProduct(
        external_id=raw.get("asin", ""),
        source=ProductSource.amazon,
        title=raw.get("title", ""),
        description=raw.get("description"),
        brand=attributes.get("brand"),
        category_path=raw.get("category_path", []),
        variants=variants,
    )


def normalize_rapidapi_fashion(raw: dict[str, Any], source: ProductSource) -> NormalizedProduct:
    variants = [
        NormalizedVariant(
            sku=str(v.get("sku", raw.get("id"))),
            size=v.get("size"),
            color=v.get("color"),
            cost_price=Decimal(str(v.get("price", raw.get("price", 0)))),
            currency=v.get("currency", raw.get("currency", "USD")),
            stock=int(v.get("stock", 0)),
            image_url=v.get("image") or raw.get("image"),
        )
        for v in (raw.get("variants") or [raw])
    ]
    return NormalizedProduct(
        external_id=str(raw.get("id")),
        source=source,
        title=raw.get("title", raw.get("name", "")),
        description=raw.get("description"),
        brand=raw.get("brand"),
        category_path=raw.get("categories", []),
        variants=variants,
    )


def _extract_attr(sku_attr: str, key: str) -> str | None:
    for part in sku_attr.split(";"):
        if key in part.lower() and ":" in part:
            return part.split(":", 1)[1]
    return None
