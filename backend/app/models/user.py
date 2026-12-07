import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.mixins import TimestampMixin


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    # False until the emailed link is clicked. Login isn't blocked on this (less
    # friction), but checkout is - see get_current_verified_user in api/deps.py.
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    # SHA-256 hash of the reset token, never the plain value (mirrors how passwords
    # themselves are stored) - the plain token only ever exists in the emailed link.
    password_reset_token_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    password_reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    email_verification_token_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    email_verification_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Encrypted at rest with the same Fernet key as api_credentials (see
    # core/security.py encrypt_secret/decrypt_secret) - it's a long-lived shared
    # secret, not a one-time token, so it can't be hashed the way passwords/tokens are.
    totp_secret: Mapped[str | None] = mapped_column(String(255))
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    # Same shape as schemas.order.ShippingAddress - prefilled at checkout.
    default_shipping_address: Mapped[dict | None] = mapped_column(JSON)
