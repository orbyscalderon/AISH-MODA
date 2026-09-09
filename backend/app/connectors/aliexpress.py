import hashlib
import hmac
import time
from typing import Any
from urllib.parse import urlencode

import httpx

from app.connectors.base import BaseConnector
from app.connectors.normalizer import normalize_aliexpress_ds_detail, normalize_aliexpress_ds_search_item
from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings

settings = get_settings()

GATEWAY_URL = "https://api-sg.aliexpress.com/sync"
AUTH_GATEWAY_URL = "https://api-sg.aliexpress.com/rest"
AUTHORIZE_URL = "https://api-sg.aliexpress.com/oauth/authorize"


class AliExpressConnector(BaseConnector):
    """Client for the AliExpress Open Platform Dropshipper API ("Drop Shipping" app
    category - aliexpress.ds.* methods), not the separate Affiliate API.

    Search/detail/order-creation all require a `session` (the OAuth access_token of
    an authorized AliExpress account) on top of the usual app_key/app_secret
    signing - see `build_authorize_url` / `exchange_code_for_token` for the OAuth
    dance, wired up in app/api/v1/endpoints/integrations.py. Calls made before an
    account is linked (no access_token yet) will fail with an API-side auth error.
    """

    source_name = "aliexpress"
    min_interval_seconds = 1.0

    def __init__(self, credentials: dict[str, str] | None = None) -> None:
        """`credentials`, if given (an admin-stored override from api_credentials,
        which is also where the OAuth callback persists the access/refresh token
        after authorization), takes precedence over the ALIEXPRESS_APP_KEY /
        ALIEXPRESS_APP_SECRET env vars."""
        creds = credentials or {}
        self.app_key = creds.get("app_key", settings.ALIEXPRESS_APP_KEY)
        self.app_secret = creds.get("app_secret", settings.ALIEXPRESS_APP_SECRET)
        self.access_token = creds.get("access_token")
        super().__init__(base_url=GATEWAY_URL)

    # --- OAuth (no app instance needed for the first step) ---------------------

    @staticmethod
    def build_authorize_url(app_key: str, redirect_uri: str, state: str | None = None) -> str:
        params = {
            "response_type": "code",
            "force_auth": "true",
            "client_id": app_key,
            "redirect_uri": redirect_uri,
        }
        if state:
            params["state"] = state
        return f"{AUTHORIZE_URL}?{urlencode(params)}"

    def _sign(self, params: dict[str, Any], sign_method: str = "md5") -> str:
        sorted_items = sorted(params.items())
        base_string = (self.app_secret or "") + "".join(f"{k}{v}" for k, v in sorted_items)
        base_string += self.app_secret or ""
        digest = hashlib.sha256 if sign_method == "sha256" else hashlib.md5
        return digest(base_string.encode()).hexdigest().upper()

    def _sign_hmac_sha256(self, method_path: str, params: dict[str, Any]) -> str:
        """The /rest auth endpoints (/auth/token/create, /auth/token/refresh) reject
        the /sync-gateway-style signature (secret-wrapped plain hash) with
        "IncompleteSignature" - they want real keyed HMAC-SHA256, base string
        prefixed with the method path, per AliExpress's newer TOP-derived "system
        interface" signing convention."""
        sorted_items = sorted(params.items())
        base_string = method_path + "".join(f"{k}{v}" for k, v in sorted_items)
        return hmac.new((self.app_secret or "").encode(), base_string.encode(), hashlib.sha256).hexdigest().upper()

    async def exchange_code_for_token(self, code: str) -> dict[str, Any]:
        """Trades the OAuth `code` AliExpress redirected back with for an
        access_token/refresh_token pair. Uses the /rest gateway (hmac-sha256
        signing), distinct from the /sync gateway (md5) used for regular ds.* API
        calls."""
        method_path = "/auth/token/create"
        params = {
            "app_key": self.app_key,
            "sign_method": "sha256",
            "timestamp": str(int(time.time() * 1000)),
            "code": code,
        }
        params["sign"] = self._sign_hmac_sha256(method_path, params)
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(f"{AUTH_GATEWAY_URL}{method_path}", data=params)
            response.raise_for_status()
            return response.json()

    async def refresh_access_token(self, refresh_token: str) -> dict[str, Any]:
        method_path = "/auth/token/refresh"
        params = {
            "app_key": self.app_key,
            "sign_method": "sha256",
            "timestamp": str(int(time.time() * 1000)),
            "refresh_token": refresh_token,
        }
        params["sign"] = self._sign_hmac_sha256(method_path, params)
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(f"{AUTH_GATEWAY_URL}{method_path}", data=params)
            response.raise_for_status()
            return response.json()

    # --- Business API (aliexpress.ds.*, /sync gateway, md5 signing) ------------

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
        if self.access_token:
            params["session"] = self.access_token
        params["sign"] = self._sign(params)
        return params

    @staticmethod
    def _raise_if_error(body: dict[str, Any]) -> None:
        """The gateway returns HTTP 200 even for API-level failures (bad
        permissions, expired session, unknown product id, ...) - the error lives in
        an `error_response` envelope instead. Left unchecked, every downstream
        `.get(..., {})` chain would silently treat that as "no data" instead of a
        failure, masking real errors as empty-but-successful imports."""
        error = body.get("error_response")
        if error:
            raise RuntimeError(f"AliExpress API error {error.get('code', '?')}: {error.get('msg', body)}")

    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        params = self._signed_params(
            "aliexpress.ds.text.search",
            {
                "keyWord": query,
                "pageIndex": page,
                "pageSize": 20,
                "currency": settings.STORE_CURRENCY,
                "local": "en_US",
                "countryCode": "US",
            },
        )
        response = await self.request("GET", "", params=params)
        body = response.json()
        self._raise_if_error(body)
        # Response envelope for aliexpress.ds.text.search - the AliExpress Open
        # Platform docs page couldn't be scraped (client-rendered), so this shape
        # is best-effort from the standard DS response convention and should be
        # confirmed against a real authorized call (see NOTE in normalizer.py).
        items = (
            body.get("aliexpress_ds_text_search_response", {})
            .get("data", {})
            .get("products", {})
            .get("selection_search_product", [])
        )
        return [normalize_aliexpress_ds_search_item(item) for item in items]

    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        params = self._signed_params(
            "aliexpress.ds.product.get",
            {
                "product_id": external_id,
                "currency": settings.STORE_CURRENCY,
                "local": "en_US",
                "ship_to_country": "US",
            },
        )
        response = await self.request("GET", "", params=params)
        body = response.json()
        self._raise_if_error(body)
        result = body.get("aliexpress_ds_product_get_response", {}).get("result", {})
        if not result.get("ae_item_base_info_dto", {}).get("product_id") and not result.get("product_id"):
            raise RuntimeError(f"AliExpress returned no product data for id {external_id}: {body}")
        return normalize_aliexpress_ds_detail(result)

    async def create_order(self, external_id: str, order_payload: dict) -> dict:
        address = order_payload.get("logistics_address", {})
        param_place_order_request = {
            "product_items": [
                {
                    "product_id": external_id,
                    "product_count": order_payload.get("quantity", 1),
                }
            ],
            "logistics_address": {
                "address": address.get("line1", ""),
                "city": address.get("city", ""),
                "contact_person": address.get("full_name", ""),
                "country": address.get("country", ""),
                "mobile_no": address.get("phone", ""),
                "province": address.get("state", ""),
                "zip": address.get("postal_code", ""),
            },
        }
        params = self._signed_params(
            "aliexpress.ds.order.create",
            {"param_place_order_request": param_place_order_request},
        )
        response = await self.request("POST", "", data=params)
        return response.json()
