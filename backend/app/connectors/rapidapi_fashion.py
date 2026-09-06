from app.connectors.base import BaseConnector
from app.connectors.normalizer import normalize_rapidapi_fashion
from app.connectors.schemas import NormalizedProduct
from app.core.config import get_settings
from app.models.product import ProductSource

settings = get_settings()


class RapidApiFashionConnector(BaseConnector):
    """Generic client for RapidAPI-hosted Shein/eBay style catalogs.

    `rapidapi_host` identifies which upstream marketplace is being queried and
    which ProductSource the results should be tagged with.
    """

    source_name = "rapidapi_fashion"
    min_interval_seconds = 0.5

    def __init__(
        self,
        rapidapi_host: str,
        source: ProductSource,
        credentials: dict[str, str] | None = None,
        base_path: str = "",
    ):
        super().__init__(base_url=f"https://{rapidapi_host}{base_path}")
        self.rapidapi_host = rapidapi_host
        self.source = source
        self.rapidapi_key = (credentials or {}).get("rapidapi_key", settings.RAPIDAPI_KEY)

    @property
    def _headers(self) -> dict[str, str]:
        return {
            "X-RapidAPI-Key": self.rapidapi_key or "",
            "X-RapidAPI-Host": self.rapidapi_host,
        }

    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        response = await self.request(
            "GET", "/search", params={"query": query, "page": page}, headers=self._headers
        )
        items = response.json().get("results", [])
        return [normalize_rapidapi_fashion(item, self.source) for item in items]

    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        response = await self.request(
            "GET", f"/product/{external_id}", headers=self._headers
        )
        return normalize_rapidapi_fashion(response.json(), self.source)
