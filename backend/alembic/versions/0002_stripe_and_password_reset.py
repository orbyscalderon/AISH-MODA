"""stripe checkout session tracking + password reset tokens

Revision ID: 0002
Revises: 0001
Create Date: 2026-09-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("stripe_checkout_session_id", sa.String(255), nullable=True))
    op.create_index(
        "ix_orders_stripe_checkout_session_id", "orders", ["stripe_checkout_session_id"], unique=True
    )

    op.add_column("users", sa.Column("password_reset_token_hash", sa.String(64), nullable=True))
    op.add_column("users", sa.Column("password_reset_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_users_password_reset_token_hash", "users", ["password_reset_token_hash"])


def downgrade() -> None:
    op.drop_index("ix_users_password_reset_token_hash", table_name="users")
    op.drop_column("users", "password_reset_expires_at")
    op.drop_column("users", "password_reset_token_hash")

    op.drop_index("ix_orders_stripe_checkout_session_id", table_name="orders")
    op.drop_column("orders", "stripe_checkout_session_id")
