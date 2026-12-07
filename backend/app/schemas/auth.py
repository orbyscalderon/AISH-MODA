import re

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.order import ShippingAddress


def validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres")
    if len(value) > 72:
        # bcrypt silently truncates/ignores anything past 72 bytes - reject
        # instead of letting someone set a password that doesn't fully "count".
        raise ValueError("La contraseña no puede tener más de 72 caracteres")
    if not re.search(r"[A-Za-z]", value):
        raise ValueError("La contraseña debe incluir al menos una letra")
    if not re.search(r"[0-9]", value):
        raise ValueError("La contraseña debe incluir al menos un número")
    return value


class UserRegister(BaseModel):
    email: EmailStr
    password: str
    full_name: str | None = None

    @field_validator("password")
    @classmethod
    def _check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class VerifyEmailIn(BaseModel):
    token: str


class ResendVerificationIn(BaseModel):
    email: EmailStr


class TotpSetupOut(BaseModel):
    secret: str
    provisioning_uri: str


class TotpCodeIn(BaseModel):
    code: str


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class ProfileUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)
    default_shipping_address: ShippingAddress | None = None


class DeleteAccountIn(BaseModel):
    password: str
