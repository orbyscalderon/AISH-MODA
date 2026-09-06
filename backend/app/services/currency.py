import time
from decimal import Decimal

import httpx

from app.core.config import get_settings

settings = get_settings()

_CACHE_TTL_SECONDS = 3600
_rate_cache: dict[str, tuple[float, Decimal]] = {}

EXCHANGE_RATE_API_URL = "https://api.exchangerate.host/latest"


async def get_exchange_rate(from_currency: str, to_currency: str) -> Decimal:
    if from_currency == to_currency:
        return Decimal("1")

    cache_key = f"{from_currency}:{to_currency}"
    cached = _rate_cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < _CACHE_TTL_SECONDS:
        return cached[1]

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            EXCHANGE_RATE_API_URL, params={"base": from_currency, "symbols": to_currency}
        )
        response.raise_for_status()
        rate = Decimal(str(response.json()["rates"][to_currency]))

    _rate_cache[cache_key] = (time.monotonic(), rate)
    return rate


async def convert(amount: Decimal, from_currency: str, to_currency: str | None = None) -> Decimal:
    to_currency = to_currency or settings.STORE_CURRENCY
    rate = await get_exchange_rate(from_currency, to_currency)
    return amount * rate
