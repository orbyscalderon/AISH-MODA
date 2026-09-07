"""track which coupon (if any) was applied to an order, and how much it discounted

Revision ID: 0005
Revises: 0004
Create Date: 2026-09-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("coupon_code", sa.String(50), nullable=True))
    op.add_column("orders", sa.Column("discount_amount", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "discount_amount")
    op.drop_column("orders", "coupon_code")
