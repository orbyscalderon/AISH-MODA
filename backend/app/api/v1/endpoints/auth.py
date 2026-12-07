import secrets
from datetime import datetime, timedelta, timezone

import uuid

from fastapi import APIRouter, Depends, Form, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_admin, get_current_user
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security import (
    create_access_token,
    decrypt_secret,
    encrypt_secret,
    generate_totp_secret,
    get_totp_provisioning_uri,
    hash_password,
    hash_token,
    verify_password,
    verify_totp_code,
)
from app.db.session import get_db
from app.models.cart import Cart, CartItem
from app.models.user import User
from app.models.wishlist import WishlistItem
from app.schemas.auth import (
    ChangePasswordIn,
    DeleteAccountIn,
    ProfileUpdateIn,
    ForgotPasswordIn,
    ResendVerificationIn,
    ResetPasswordIn,
    Token,
    TotpCodeIn,
    TotpSetupOut,
    UserRegister,
    VerifyEmailIn,
)
from app.schemas.user import UserOut
from app.services.email import send_password_reset_email, send_verification_email

router = APIRouter()
settings = get_settings()

RESET_TOKEN_TTL = timedelta(hours=1)
VERIFICATION_TOKEN_TTL = timedelta(hours=24)
TOTP_REQUIRED_DETAIL = "Se requiere código de autenticación de dos factores"


def _is_expired(expires_at: datetime | None) -> bool:
    if not expires_at:
        return True
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at < datetime.now(timezone.utc)


async def _issue_verification_email(db: AsyncSession, user: User) -> None:
    token = secrets.token_urlsafe(32)
    user.email_verification_token_hash = hash_token(token)
    user.email_verification_expires_at = datetime.now(timezone.utc) + VERIFICATION_TOKEN_TTL
    await db.commit()
    verify_url = f"{settings.FRONTEND_URL}/verify-email?token={token}"
    await send_verification_email(user.email, verify_url)


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def register(request: Request, payload: UserRegister, db: AsyncSession = Depends(get_db)) -> User:
    existing = await db.scalar(select(User).where(User.email == payload.email))
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")

    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    await _issue_verification_email(db, user)
    return user


@router.post("/login", response_model=Token)
@limiter.limit("10/minute")
async def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    totp_code: str | None = Form(None),
    db: AsyncSession = Depends(get_db),
) -> Token:
    user = await db.scalar(select(User).where(User.email == form_data.username))
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Esta cuenta está desactivada. Contacta a soporte.")

    if user.is_admin and user.totp_enabled:
        if not totp_code or not verify_totp_code(decrypt_secret(user.totp_secret), totp_code):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=TOTP_REQUIRED_DETAIL)

    access_token = create_access_token(subject=str(user.id))
    return Token(access_token=access_token)


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: ProfileUpdateIn, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> User:
    changes = payload.model_dump(exclude_unset=True)
    if "full_name" in changes:
        user.full_name = (changes["full_name"] or "").strip() or None
    if "default_shipping_address" in changes:
        user.default_shipping_address = changes["default_shipping_address"]
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/change-password")
@limiter.limit("5/minute")
async def change_password(
    request: Request,
    payload: ChangePasswordIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="La contraseña actual no es correcta")
    user.hashed_password = hash_password(payload.new_password)
    await db.commit()
    return {"message": "Contraseña actualizada correctamente."}


@router.delete("/me")
@limiter.limit("5/minute")
async def delete_me(
    request: Request,
    payload: DeleteAccountIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    """Erases the customer's personal data but keeps the row: their past orders
    still reference it and must be kept for accounting/tax records. The email is
    replaced with a non-deliverable placeholder (freeing the real one for a new
    sign-up), the password can never match again, and the account is disabled."""
    if user.is_admin:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Una cuenta de administrador no se puede borrar desde aquí")
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="La contraseña no es correcta")

    cart = await db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart:
        await db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        await db.delete(cart)
    await db.execute(delete(WishlistItem).where(WishlistItem.user_id == user.id))

    user.email = f"deleted-{uuid.uuid4().hex}@deleted.invalid"
    user.full_name = None
    user.default_shipping_address = None
    user.hashed_password = hash_password(secrets.token_urlsafe(32))
    user.is_active = False
    user.password_reset_token_hash = None
    user.email_verification_token_hash = None
    await db.commit()
    return {"message": "Tu cuenta fue eliminada."}


@router.post("/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(
    request: Request, payload: ForgotPasswordIn, db: AsyncSession = Depends(get_db)
) -> dict[str, str]:
    user = await db.scalar(select(User).where(User.email == payload.email))
    if user:
        token = secrets.token_urlsafe(32)
        user.password_reset_token_hash = hash_token(token)
        user.password_reset_expires_at = datetime.now(timezone.utc) + RESET_TOKEN_TTL
        await db.commit()
        reset_url = f"{settings.FRONTEND_URL}/reset-password?token={token}"
        await send_password_reset_email(user.email, reset_url)

    # Same response whether or not the email is registered - otherwise this
    # endpoint becomes a way to check which emails have an account.
    return {"message": "Si el correo existe, se envió un enlace para restablecer la contraseña."}


@router.post("/reset-password")
@limiter.limit("5/minute")
async def reset_password(
    request: Request, payload: ResetPasswordIn, db: AsyncSession = Depends(get_db)
) -> dict[str, str]:
    token_hash = hash_token(payload.token)
    user = await db.scalar(select(User).where(User.password_reset_token_hash == token_hash))

    if not user or _is_expired(user.password_reset_expires_at):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token inválido o expirado")

    user.hashed_password = hash_password(payload.new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    await db.commit()
    return {"message": "Contraseña actualizada correctamente."}


@router.post("/verify-email")
async def verify_email(payload: VerifyEmailIn, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    token_hash = hash_token(payload.token)
    user = await db.scalar(select(User).where(User.email_verification_token_hash == token_hash))

    if not user or _is_expired(user.email_verification_expires_at):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enlace de confirmación inválido o expirado")

    user.is_verified = True
    user.email_verification_token_hash = None
    user.email_verification_expires_at = None
    await db.commit()
    return {"message": "Correo confirmado correctamente."}


@router.post("/resend-verification")
@limiter.limit("5/minute")
async def resend_verification(
    request: Request, payload: ResendVerificationIn, db: AsyncSession = Depends(get_db)
) -> dict[str, str]:
    user = await db.scalar(select(User).where(User.email == payload.email))
    if user and not user.is_verified:
        await _issue_verification_email(db, user)

    # Same response either way - don't leak whether the email is registered or already verified.
    return {"message": "Si el correo existe y no está confirmado, te enviamos un nuevo enlace."}


@router.post("/2fa/setup", response_model=TotpSetupOut)
async def setup_totp(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_admin)) -> TotpSetupOut:
    """Generates a new secret and stores it (encrypted, not yet enabled) - the
    plain secret is only ever returned here, right at setup time, so the admin
    can add it to an authenticator app. /2fa/enable then confirms it actually works."""
    secret = generate_totp_secret()
    user.totp_secret = encrypt_secret(secret)
    user.totp_enabled = False
    await db.commit()
    return TotpSetupOut(secret=secret, provisioning_uri=get_totp_provisioning_uri(secret, user.email))


@router.post("/2fa/enable")
async def enable_totp(
    payload: TotpCodeIn, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_admin)
) -> dict[str, str]:
    if not user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Primero genera un secreto con /2fa/setup")
    if not verify_totp_code(decrypt_secret(user.totp_secret), payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código incorrecto")

    user.totp_enabled = True
    await db.commit()
    return {"message": "Autenticación de dos factores activada."}


@router.post("/2fa/disable")
async def disable_totp(
    payload: TotpCodeIn, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_admin)
) -> dict[str, str]:
    if not user.totp_enabled or not user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="La autenticación de dos factores no está activada")
    if not verify_totp_code(decrypt_secret(user.totp_secret), payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código incorrecto")

    user.totp_enabled = False
    user.totp_secret = None
    await db.commit()
    return {"message": "Autenticación de dos factores desactivada."}
