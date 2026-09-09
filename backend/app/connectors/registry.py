from app.connectors.aliexpress import AliExpressConnector
from app.connectors.amazon import AmazonConnector
from app.connectors.base import BaseConnector
from app.connectors.otapi_shein import OtapiSheinConnector
from app.connectors.rapidapi_fashion import RapidApiFashionConnector
from app.models.product import ProductSource

# eBay only for now - Shein moved to the dedicated OtapiSheinConnector below
# (verified against a real listing; this generic /search + /product/{id} shape
# was a placeholder guess never confirmed against an actual RapidAPI listing).
RAPIDAPI_HOSTS = {
    ProductSource.ebay: "ebay-api.p.rapidapi.com",
}


def get_connector(source: ProductSource, credentials: dict[str, str] | None = None) -> BaseConnector:
    """`credentials`, when given, is an admin-stored api_credentials override
    (see app/services/credentials.py); omit it to fall back to .env settings."""
    if source == ProductSource.aliexpress:
        return AliExpressConnector(credentials)
    if source == ProductSource.amazon:
        return AmazonConnector(credentials)
    if source == ProductSource.shein:
        return OtapiSheinConnector(credentials)
    if source in RAPIDAPI_HOSTS:
        return RapidApiFashionConnector(RAPIDAPI_HOSTS[source], source, credentials)
    raise ValueError(f"No connector configured for source '{source.value}'")
