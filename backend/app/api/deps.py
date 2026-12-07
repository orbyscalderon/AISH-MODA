import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")
# auto_error=False: missing/invalid token means "anonymous", not a 401 - used
# where guest checkout is allowed alongside authenticated checkout.
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


async def get_current_user(
    token: str = Depends(oauth2_scheme), db: AsyncSession = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    user_id = decode_access_token(token)
    if user_id is None:
        raise credentials_exception

    user = await db.get(User, uuid.UUID(user_id))
    if user is None or not user.is_active:
        raise credentials_exception
    return user


async def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required")
    return user


ADMIN_2FA_REQUIRED_DETAIL = "Activa la verificación en dos pasos (2FA) en Seguridad para usar el panel."


async def require_admin_2fa(user: User = Depends(get_current_admin)) -> User:
    """Guards /admin/* when REQUIRE_ADMIN_2FA is on. The /auth/2fa/* endpoints
    only use get_current_admin, so an admin can still turn 2FA on."""
    if get_settings().REQUIRE_ADMIN_2FA and not user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=ADMIN_2FA_REQUIRED_DETAIL)
    return user


async def get_current_verified_user(user: User = Depends(get_current_user)) -> User:
    """Login stays open to unverified accounts (less friction), but real money
    (checkout) requires a confirmed email first."""
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debes confirmar tu correo antes de poder comprar. Revisa tu bandeja de entrada.",
        )
    return user


async def get_optional_verified_user(
    token: str | None = Depends(oauth2_scheme_optional), db: AsyncSession = Depends(get_db)
) -> User | None:
    """For checkout: returns None for a guest (no/invalid token) rather than 401ing,
    so the endpoint can decide between the authenticated and guest paths itself.
    A present-but-unverified account is still rejected here (matches the logged-in
    checkout rule) rather than silently falling back to "treat them as a guest"."""
    if not token:
        return None
    user_id = decode_access_token(token)
    if not user_id:
        return None
    user = await db.get(User, uuid.UUID(user_id))
    if not user or not user.is_active:
        return None
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debes confirmar tu correo antes de poder comprar. Revisa tu bandeja de entrada.",
        )
    return user
