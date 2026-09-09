from typing import Any

from app.connectors.base import BaseConnector
from app.connectors.normalizer import normalize_otapi_shein_detail, normalize_otapi_shein_search_item
from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings

settings = get_settings()

GATEWAY_URL = "https://otapi-shein.p.rapidapi.com"
RAPIDAPI_HOST = "otapi-shein.p.rapidapi.com"


class OtapiSheinConnector(BaseConnector):
    """Client for the "Otapi Shein" API on RapidAPI (SetaLabs) - a dedicated Shein
    catalog connector, not the generic RapidApiFashionConnector (that one's
    /search + /product/{id} shape was a placeholder guess that doesn't match any
    real listing; this one was verified live against real search + detail
    responses). eBay still goes through the generic connector until it gets the
    same live-verification treatment.
    """

    source_name = "shein"
    min_interval_seconds = 1.0

    def __init__(self, credentials: dict[str, str] | None = None) -> None:
        creds = credentials or {}
        self.rapidapi_key = creds.get("rapidapi_key", settings.RAPIDAPI_KEY)
        super().__init__(base_url=GATEWAY_URL, timeout=30.0)  # this API is slow (~15s typical)

    @property
    def _headers(self) -> dict[str, str]:
        return {
            "x-rapidapi-host": RAPIDAPI_HOST,
            "x-rapidapi-key": self.rapidapi_key or "",
        }

    @staticmethod
    def _raise_if_error(body: dict[str, Any]) -> None:
        code = body.get("ErrorCode")
        if code and code != "Ok":
            raise RuntimeError(f"Otapi Shein API error {code}: {body.get('ErrorDescription', body)}")

    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        frame_size = 20
        params = {
            "language": "en",
            "framePosition": (page - 1) * frame_size,
            "frameSize": frame_size,
            "ItemTitle": query,
        }
        response = await self.request("GET", "/BatchSearchItemsFrame", params=params, headers=self._headers)
        body = response.json()
        self._raise_if_error(body)
        items = body.get("Result", {}).get("Items", {}).get("Items", {}).get("Content", [])
        return [normalize_otapi_shein_search_item(item) for item in items]

    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        params = {"language": "en", "itemId": external_id}
        response = await self.request("GET", "/BatchGetItemFullInfo", params=params, headers=self._headers)
        body = response.json()
        self._raise_if_error(body)
        item = body.get("Result", {}).get("Item")
        if not item or not item.get("Id"):
            raise RuntimeError(f"Otapi Shein returned no item data for id {external_id}: {body}")
        return normalize_otapi_shein_detail(item)
