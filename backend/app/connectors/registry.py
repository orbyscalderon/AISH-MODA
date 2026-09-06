from app.connectors.aliexpress import AliExpressConnector
from app.connectors.amazon import AmazonConnector
from app.connectors.base import BaseConnector
from app.connectors.rapidapi_fashion import RapidApiFashionConnector
from app.models.product import ProductSource

RAPIDAPI_HOSTS = {
    ProductSource.shein: "shein-api.p.rapidapi.com",
    ProductSource.ebay: "ebay-api.p.rapidapi.com",
}


def get_connector(source: ProductSource, credentials: dict[str, str] | None = None) -> BaseConnector:
    """`credentials`, when given, is an admin-stored api_credentials override
    (see app/services/credentials.py); omit it to fall back to .env settings."""
    if source == ProductSource.aliexpress:
        return AliExpressConnector(credentials)
    if source == ProductSource.amazon:
        return AmazonConnector(credentials)
    if source in RAPIDAPI_HOSTS:
        return RapidApiFashionConnector(RAPIDAPI_HOSTS[source], source, credentials)
    raise ValueError(f"No connector configured for source '{source.value}'")
