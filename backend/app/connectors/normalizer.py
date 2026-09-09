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
    gallery = [u for u in (multimedia.get("image_urls") or "").split(";") if u] or None
    default_image = gallery[0] if gallery else None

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
        # Lead the gallery with this SKU's own color/variant photo (if the API gave
        # one) followed by the rest of the product's shared gallery, deduped -
        # otherwise every variant just shares the same product-level gallery.
        variant_gallery = (
            [sku_image] + [u for u in (gallery or []) if u != sku_image] if sku_image else gallery
        )
        variants.append(
            NormalizedVariant(
                sku=str(sku.get("sku_id", "")),
                size=size,
                color=color,
                cost_price=Decimal(str(sku.get("offer_sale_price", sku.get("sku_price", 0)))),
                currency=sku.get("currency_code", currency),
                stock=int(sku.get("sku_available_stock", 0)),
                image_url=sku_image or default_image,
                image_urls=variant_gallery,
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
                image_urls=gallery,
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


def _otapi_internal_price(price_block: dict[str, Any]) -> tuple[Decimal, str]:
    internal = price_block.get("ConvertedPriceList", {}).get("Internal", {})
    return Decimal(str(internal.get("Price", 0))), internal.get("Code", "USD")


def _otapi_gallery(raw: dict[str, Any]) -> list[str] | None:
    """Otapi's `Pictures` list carries the full gallery (Url plus Small/Medium/
    Large variants + IsMain) on both search results and detail responses - use
    the largest available size per photo, main image first."""
    pictures = raw.get("Pictures") or []
    if not pictures:
        return None
    ordered = sorted(pictures, key=lambda p: not p.get("IsMain"))
    urls = [p.get("Large", {}).get("Url") or p.get("Url") for p in ordered]
    return [u for u in urls if u] or None


def normalize_otapi_shein_search_item(raw: dict[str, Any]) -> NormalizedProduct:
    """BatchSearchItemsFrame (Otapi Shein, RapidAPI) list item -> NormalizedProduct.

    Verified against a real live search response. Search results carry a single
    aggregate MasterQuantity (no per-SKU breakdown) - one default variant here is
    enough for the admin importer's result list; get_product_detail's
    ConfiguredItems is what supplies real per-SKU size/color/stock on import.
    """
    price, currency = _otapi_internal_price(raw.get("Price", {}))
    gallery = _otapi_gallery(raw)
    return NormalizedProduct(
        external_id=str(raw.get("Id", "")),
        source=ProductSource.shein,
        title=raw.get("Title", ""),
        brand=raw.get("BrandName"),
        variants=[
            NormalizedVariant(
                sku=str(raw.get("Id", "")),
                cost_price=price,
                currency=currency,
                stock=int(raw.get("MasterQuantity", 0)),
                image_url=raw.get("MainPictureUrl"),
                image_urls=gallery,
            )
        ],
    )


def normalize_otapi_shein_detail(raw: dict[str, Any]) -> NormalizedProduct:
    """BatchGetItemFullInfo (Otapi Shein, RapidAPI) response -> NormalizedProduct.

    Verified against a real live detail response. Each ConfiguredItems entry is a
    SKU; its Configurators are opaque {Pid, Vid} pairs resolved via the sibling
    Attributes list (each Attributes entry with IsConfigurator=true maps a
    (Pid, Vid) pair to a human PropertyName/Value, e.g. "Size" -> "M").
    """
    default_image = raw.get("MainPictureUrl")
    # Shein's detail response only carries one shared gallery for the whole
    # product - unlike AliExpress, ConfiguredItems (SKUs) don't have their own
    # per-color photos here, so every variant gets the same gallery.
    gallery = _otapi_gallery(raw)

    attr_lookup: dict[tuple[str | None, str | None], tuple[str, str]] = {}
    for attr in raw.get("Attributes", []):
        if attr.get("IsConfigurator"):
            attr_lookup[(attr.get("Pid"), attr.get("Vid"))] = (
                attr.get("PropertyName", ""),
                attr.get("Value", ""),
            )

    variants = []
    for sku in raw.get("ConfiguredItems", []):
        size = color = None
        for cfg in sku.get("Configurators", []):
            prop_name, value = attr_lookup.get((cfg.get("Pid"), cfg.get("Vid")), ("", ""))
            prop_name_lower = prop_name.lower()
            if "color" in prop_name_lower:
                color = value
            elif "size" in prop_name_lower:
                size = value
        price, currency = _otapi_internal_price(sku.get("Price", {}))
        variants.append(
            NormalizedVariant(
                sku=str(sku.get("Id", "")),
                size=size,
                color=color,
                cost_price=price,
                currency=currency,
                stock=int(sku.get("Quantity", 0)),
                image_url=default_image,
                image_urls=gallery,
            )
        )

    if not variants:
        price, currency = _otapi_internal_price(raw.get("Price", {}))
        variants = [
            NormalizedVariant(
                sku=str(raw.get("Id", "")),
                cost_price=price,
                currency=currency,
                stock=int(raw.get("MasterQuantity", 0)),
                image_url=default_image,
                image_urls=gallery,
            )
        ]

    return NormalizedProduct(
        external_id=str(raw.get("Id", "")),
        source=ProductSource.shein,
        title=raw.get("Title", ""),
        brand=raw.get("BrandName"),
        variants=variants,
    )
