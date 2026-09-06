import datetime
import hashlib
import hmac
import json
from typing import Any

from app.connectors.base import BaseConnector
from app.connectors.normalizer import normalize_amazon
from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings

settings = get_settings()

SERVICE = "ProductAdvertisingAPI"
HOST = "webservices.amazon.com"
REGION = "us-east-1"
MARKETPLACE = "www.amazon.com"
URI_SEARCH = "/paapi5/searchitems"
URI_GET = "/paapi5/getitems"
URI_VARIATIONS = "/paapi5/getvariations"
RESOURCES = [
    "ItemInfo.Title",
    "ItemInfo.ByLineInfo",
    "ItemInfo.Features",
    "Offers.Listings.Price",
    "Offers.Listings.Availability.Message",
    "Images.Primary.Large",
]
VARIATION_RESOURCES = [
    "ItemInfo.Title",
    "ItemInfo.ByLineInfo",
    "Offers.Listings.Price",
    "Offers.Listings.Availability.Message",
    "Images.Primary.Large",
]


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _signing_key(secret_key: str, date_stamp: str) -> bytes:
    k_date = _hmac_sha256(f"AWS4{secret_key}".encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, REGION)
    k_service = _hmac_sha256(k_region, SERVICE)
    return _hmac_sha256(k_service, "aws4_request")


class AmazonConnector(BaseConnector):
    """Client for Amazon's Product Advertising API 5.0 (search + item detail via
    affiliate links). PA-API has no purchase endpoint, so orders for this source
    are handed off through an affiliate redirect (see app/services/fulfillment.py).
    Requests are signed with AWS Signature V4 using AMAZON_ACCESS_KEY / AMAZON_SECRET_KEY.
    """

    source_name = "amazon"
    min_interval_seconds = 1.0

    def __init__(self, credentials: dict[str, str] | None = None) -> None:
        creds = credentials or {}
        self.access_key = creds.get("access_key", settings.AMAZON_ACCESS_KEY)
        self.secret_key = creds.get("secret_key", settings.AMAZON_SECRET_KEY)
        self.partner_tag = creds.get("partner_tag", settings.AMAZON_PARTNER_TAG)
        super().__init__(base_url=f"https://{HOST}")

    async def _signed_post(self, uri: str, target: str, payload: dict[str, Any]) -> dict[str, Any]:
        body = json.dumps(payload)
        amz_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        date_stamp = amz_date[:8]

        canonical_headers = (
            "content-encoding:amz-1.0\n"
            "content-type:application/json; charset=utf-8\n"
            f"host:{HOST}\n"
            f"x-amz-date:{amz_date}\n"
            f"x-amz-target:{target}\n"
        )
        signed_headers = "content-encoding;content-type;host;x-amz-date;x-amz-target"
        payload_hash = hashlib.sha256(body.encode("utf-8")).hexdigest()
        canonical_request = "\n".join(["POST", uri, "", canonical_headers, signed_headers, payload_hash])

        credential_scope = f"{date_stamp}/{REGION}/{SERVICE}/aws4_request"
        string_to_sign = "\n".join(
            [
                "AWS4-HMAC-SHA256",
                amz_date,
                credential_scope,
                hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
            ]
        )
        signature = hmac.new(
            _signing_key(self.secret_key or "", date_stamp),
            string_to_sign.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        authorization = (
            f"AWS4-HMAC-SHA256 Credential={self.access_key}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )

        headers = {
            "content-encoding": "amz-1.0",
            "content-type": "application/json; charset=utf-8",
            "host": HOST,
            "x-amz-date": amz_date,
            "x-amz-target": target,
            "Authorization": authorization,
        }

        response = await self.request("POST", uri, content=body, headers=headers)
        return response.json()

    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        payload = {
            "Keywords": query,
            "ItemPage": page,
            "PartnerTag": self.partner_tag,
            "PartnerType": "Associates",
            "Marketplace": MARKETPLACE,
            "Resources": RESOURCES,
        }
        data = await self._signed_post(
            URI_SEARCH, "com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems", payload
        )
        items = data.get("SearchResult", {}).get("Items", [])
        return [normalize_amazon(_flatten_item(item)) for item in items]

    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        payload = {
            "ItemIds": [external_id],
            "PartnerTag": self.partner_tag,
            "PartnerType": "Associates",
            "Marketplace": MARKETPLACE,
            "Resources": RESOURCES,
        }
        data = await self._signed_post(
            URI_GET, "com.amazon.paapi5.v1.ProductAdvertisingAPIv1.GetItems", payload
        )
        items = data.get("ItemsResult", {}).get("Items", [])
        if not items:
            raise ValueError(f"Amazon item {external_id} not found")
        parent = items[0]

        variation_items = await self._get_variation_items(external_id)
        if not variation_items:
            return normalize_amazon(_flatten_item(parent))
        return normalize_amazon(_flatten_variation_family(parent, variation_items))

    async def _get_variation_items(self, external_id: str) -> list[dict[str, Any]]:
        """Fetches sibling ASINs (other sizes/colors of the same product). Not every
        ASIN is part of a variation family, and PA-API 400s for those - that's not
        an error worth surfacing, just means this product has a single variant."""
        payload = {
            "ASIN": external_id,
            "PartnerTag": self.partner_tag,
            "PartnerType": "Associates",
            "Marketplace": MARKETPLACE,
            "Resources": VARIATION_RESOURCES,
        }
        try:
            data = await self._signed_post(
                URI_VARIATIONS, "com.amazon.paapi5.v1.ProductAdvertisingAPIv1.GetVariations", payload
            )
        except Exception:
            return []
        return data.get("VariationsResult", {}).get("Items", [])


def _flatten_item(item: dict[str, Any]) -> dict[str, Any]:
    listings = item.get("Offers", {}).get("Listings", [])
    price = listings[0].get("Price", {}).get("Amount") if listings else None
    currency = listings[0].get("Price", {}).get("Currency", "USD") if listings else "USD"
    image = item.get("Images", {}).get("Primary", {}).get("Large", {}).get("URL")
    item_info = item.get("ItemInfo", {})

    return {
        "asin": item.get("ASIN"),
        "title": item_info.get("Title", {}).get("DisplayValue", ""),
        "description": None,
        "attributes": {
            "brand": item_info.get("ByLineInfo", {}).get("Brand", {}).get("DisplayValue"),
        },
        "category_path": [],
        "offers": [
            {
                "price": price if price is not None else 0,
                "currency": currency,
                "availability": "InStock" if price is not None else "OutOfStock",
            }
        ],
        "images": [image] if image else [],
    }


def _flatten_variation_family(parent: dict[str, Any], variation_items: list[dict[str, Any]]) -> dict[str, Any]:
    """Builds the multi-variant raw shape normalize_amazon expects (same "variants"
    convention as the RapidAPI normalizer) from a GetVariations response - each
    sibling ASIN becomes one NormalizedVariant (its own size/color/price/stock/image)."""
    parent_info = parent.get("ItemInfo", {})

    variants = []
    for item in variation_items:
        listings = item.get("Offers", {}).get("Listings", [])
        price = listings[0].get("Price", {}).get("Amount") if listings else None
        currency = listings[0].get("Price", {}).get("Currency", "USD") if listings else "USD"
        image = item.get("Images", {}).get("Primary", {}).get("Large", {}).get("URL")
        # PA-API reports which dimensions (Size, Color, ...) vary within the family,
        # and each item lists its own values for those dimensions here.
        dimension_values = {
            attr.get("Name", "").lower(): attr.get("Value")
            for attr in item.get("VariationAttributes", [])
        }
        variants.append(
            {
                "sku": item.get("ASIN"),
                "size": dimension_values.get("size"),
                "color": dimension_values.get("color"),
                "price": price if price is not None else 0,
                "currency": currency,
                "stock": 100 if price is not None else 0,
                "image": image,
            }
        )

    return {
        "asin": parent.get("ASIN"),
        "title": parent_info.get("Title", {}).get("DisplayValue", ""),
        "attributes": {"brand": parent_info.get("ByLineInfo", {}).get("Brand", {}).get("DisplayValue")},
        "category_path": [],
        "variants": variants,
    }
