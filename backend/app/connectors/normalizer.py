from decimal import Decimal
from typing import Any

from app.connectors.schemas import NormalizedProduct, NormalizedVariant
from app.models.product import ProductSource


def normalize_aliexpress_ds_detail(raw: dict[str, Any]) -> NormalizedProduct:
    """aliexpress.ds.product.get (Dropshipper API) response -> NormalizedProduct.

    Field paths confirmed against a real authorized response. Two things that
    aren't where the near-identical-looking Affiliate API DTOs would put them:
    - Brand lives in ae_item_properties.ae_item_property[] (attr_name="Brand Name"),
      not a `brand_name` field on ae_item_base_info_dto.
    - Per-SKU size/color live in each SKU's ae_sku_property_dtos list (name/value
      pairs, e.g. sku_property_name="Color"), not encoded in a `sku_attr` string -
      sku_attr there is an opaque "propertyId:valueId" pair, not human-readable.
    category_path is left empty: the response only carries a numeric category_id,
    no category name to slot into the catalog's category tree.
    """
    base_info = raw.get("ae_item_base_info_dto", {})
    multimedia = raw.get("ae_multimedia_info_dto", {})
    currency = base_info.get("currency_code", "USD")
    image_urls = (multimedia.get("image_urls") or "").split(";")
    default_image = image_urls[0] if image_urls and image_urls[0] else None

    brand = None
    for prop in raw.get("ae_item_properties", {}).get("ae_item_property", []):
        if prop.get("attr_name") == "Brand Name":
            brand = prop.get("attr_value")
            break

    skus = raw.get("ae_item_sku_info_dtos", {}).get("ae_item_sku_info_d_t_o") or []
    variants = []
    for sku in skus:
        size = color = sku_image = None
        for prop in sku.get("ae_sku_property_dtos", {}).get("ae_sku_property_d_t_o", []):
            prop_name = (prop.get("sku_property_name") or "").lower()
            if "color" in prop_name:
                color = prop.get("sku_property_value")
            elif "size" in prop_name:
                size = prop.get("sku_property_value")
            if not sku_image and prop.get("sku_image"):
                sku_image = prop["sku_image"]
        variants.append(
            NormalizedVariant(
                sku=str(sku.get("sku_id", "")),
                size=size,
                color=color,
                cost_price=Decimal(str(sku.get("offer_sale_price", sku.get("sku_price", 0)))),
                currency=sku.get("currency_code", currency),
                stock=int(sku.get("sku_available_stock", 0)),
                image_url=sku_image or default_image,
            )
        )
    if not variants:
        variants = [
            NormalizedVariant(
                sku=str(base_info.get("product_id", "")),
                cost_price=Decimal("0"),
                currency=currency,
                stock=0,
                image_url=default_image,
            )
        ]

    return NormalizedProduct(
        external_id=str(base_info.get("product_id", "")),
        source=ProductSource.aliexpress,
        title=base_info.get("subject", ""),
        description=base_info.get("detail"),
        brand=brand,
        category_path=[],
        variants=variants,
    )


def normalize_aliexpress_ds_search_item(raw: dict[str, Any]) -> NormalizedProduct:
    """aliexpress.ds.text.search (Dropshipper API) list item -> NormalizedProduct.

    Field names confirmed against a real authorized search response (targetSalePrice
    is already converted to the `currency` param passed on the request, per
    targetOriginalPriceCurrency - unlike `salePrice`, which is in the seller's
    native currency, usually CNY). Search results are lightweight (itemId/title/
    price/image only, no SKU or stock breakdown, no category names - only opaque
    cateId ids) - a single default variant here is enough to render results in the
    admin importer; the real variant list comes from get_product_detail once an
    item is selected to import.
    """
    currency = raw.get("targetOriginalPriceCurrency", "USD")
    price = raw.get("targetSalePrice", raw.get("salePrice", 0))
    return NormalizedProduct(
        external_id=str(raw.get("itemId", "")),
        source=ProductSource.aliexpress,
        title=raw.get("title", ""),
        variants=[
            NormalizedVariant(
                sku=str(raw.get("itemId", "")),
                cost_price=Decimal(str(price)),
                currency=currency,
                stock=0,
                image_url=raw.get("itemMainPic"),
            )
        ],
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
