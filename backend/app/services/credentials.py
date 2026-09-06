import json

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_secret, encrypt_secret
from app.models.api_credential import ApiCredential


async def get_provider_credentials(db: AsyncSession, provider: str) -> dict[str, str] | None:
    """DB-stored override for a provider's keys, set via the admin panel. None if unset/inactive,
    in which case connectors fall back to their .env defaults."""
    cred = await db.scalar(
        select(ApiCredential).where(ApiCredential.provider == provider, ApiCredential.is_active.is_(True))
    )
    if not cred:
        return None
    return json.loads(decrypt_secret(cred.encrypted_payload))


async def set_provider_credentials(db: AsyncSession, provider: str, payload: dict[str, str]) -> ApiCredential:
    encrypted = encrypt_secret(json.dumps(payload))
    cred = await db.scalar(select(ApiCredential).where(ApiCredential.provider == provider))
    if cred:
        cred.encrypted_payload = encrypted
        cred.is_active = True
    else:
        cred = ApiCredential(provider=provider, encrypted_payload=encrypted)
        db.add(cred)
    return cred
