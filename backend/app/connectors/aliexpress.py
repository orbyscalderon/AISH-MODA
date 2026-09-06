import hashlib
import time
from typing import Any

from app.connectors.base import BaseConnector
from app.connectors.normalizer import normalize_aliexpress
from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings

settings = get_settings()

GATEWAY_URL = "https://api-sg.aliexpress.com/sync"


class AliExpressConnector(BaseConnector):
    """Client for the AliExpress Open Platform API (dropshipping affiliate API).

    Uses the standard AliExpress signature scheme (MD5 of sorted params + app secret).
    Requires ALIEXPRESS_APP_KEY / ALIEXPRESS_APP_SECRET to be configured.
    """

    source_name = "aliexpress"
    min_interval_seconds = 1.0

    def __init__(self, credentials: dict[str, str] | None = None) -> None:
        """`credentials`, if given (an admin-stored override from api_credentials),
        takes precedence over the ALIEXPRESS_APP_KEY / ALIEXPRESS_APP_SECRET env vars."""
        creds = credentials or {}
        self.app_key = creds.get("app_key", settings.ALIEXPRESS_APP_KEY)
        self.app_secret = creds.get("app_secret", settings.ALIEXPRESS_APP_SECRET)
        super().__init__(base_url=GATEWAY_URL)

    def _sign(self, params: dict[str, Any]) -> str:
        sorted_items = sorted(params.items())
        base_string = (self.app_secret or "") + "".join(f"{k}{v}" for k, v in sorted_items)
        base_string += self.app_secret or ""
        return hashlib.md5(base_string.encode()).hexdigest().upper()

    def _signed_params(self, method: str, extra: dict[str, Any]) -> dict[str, Any]:
        params = {
            "app_key": self.app_key,
            "method": method,
            "sign_method": "md5",
            "timestamp": str(int(time.time() * 1000)),
            "v": "2.0",
            "format": "json",
            **extra,
        }
        params["sign"] = self._sign(params)
        return params

    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        params = self._signed_params(
            "aliexpress.affiliate.product.query",
            {"keywords": query, "page_no": page, "page_size": 20},
        )
        response = await self.request("GET", "", params=params)
        items = (
            response.json()
            .get("aliexpress_affiliate_product_query_response", {})
            .get("resp_result", {})
            .get("result", {})
            .get("products", {})
            .get("product", [])
        )
        return [normalize_aliexpress(item) for item in items]

    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        params = self._signed_params(
            "aliexpress.affiliate.productdetail.get",
            {"product_ids": external_id},
        )
        response = await self.request("GET", "", params=params)
        items = (
            response.json()
            .get("aliexpress_affiliate_productdetail_get_response", {})
            .get("resp_result", {})
            .get("result", {})
            .get("products", {})
            .get("product", [])
        )
        return normalize_aliexpress(items[0])

    async def create_order(self, external_id: str, order_payload: dict) -> dict:
        params = self._signed_params(
            "aliexpress.trade.buy.placeorder",
            {"product_id": external_id, **order_payload},
        )
        response = await self.request("POST", "", data=params)
        return response.json()
