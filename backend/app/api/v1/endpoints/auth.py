import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token, hash_password, hash_token, verify_password
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordIn,
    ResendVerificationIn,
    ResetPasswordIn,
    Token,
    UserRegister,
    VerifyEmailIn,
)
from app.schemas.user import UserOut
from app.services.email import send_password_reset_email, send_verification_email

router = APIRouter()
settings = get_settings()

RESET_TOKEN_TTL = timedelta(hours=1)
VERIFICATION_TOKEN_TTL = timedelta(hours=24)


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
    request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)
) -> Token:
    user = await db.scalar(select(User).where(User.email == form_data.username))
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")

    access_token = create_access_token(subject=str(user.id))
    return Token(access_token=access_token)


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)) -> User:
    return user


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
