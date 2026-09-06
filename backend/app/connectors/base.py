import asyncio
import time
from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.connectors.schemas import NormalizedProduct


class RateLimiter:
    """Throttles calls to at most one every `min_interval_seconds`, per connector instance."""

    def __init__(self, min_interval_seconds: float):
        self.min_interval_seconds = min_interval_seconds
        self._lock = asyncio.Lock()
        self._last_call = 0.0

    async def wait(self) -> None:
        async with self._lock:
            elapsed = time.monotonic() - self._last_call
            remaining = self.min_interval_seconds - elapsed
            if remaining > 0:
                await asyncio.sleep(remaining)
            self._last_call = time.monotonic()


class BaseConnector(ABC):
    source_name: str
    min_interval_seconds: float = 0.5

    def __init__(self, base_url: str, timeout: float = 15.0):
        self._client = httpx.AsyncClient(base_url=base_url, timeout=timeout)
        self._rate_limiter = RateLimiter(self.min_interval_seconds)

    async def request(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        await self._rate_limiter.wait()
        response = await self._client.request(method, path, **kwargs)
        response.raise_for_status()
        return response

    async def aclose(self) -> None:
        await self._client.aclose()

    @abstractmethod
    async def search_products(self, query: str, page: int = 1) -> list[NormalizedProduct]:
        ...

    @abstractmethod
    async def get_product_detail(self, external_id: str) -> NormalizedProduct:
        ...

    async def create_order(self, external_id: str, order_payload: dict) -> dict:
        raise NotImplementedError(f"{self.source_name} does not support automated order creation")
