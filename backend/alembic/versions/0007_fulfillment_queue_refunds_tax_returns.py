"""fulfillment queue, admin refunds, sales tax, returns, saved address

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("order_items", sa.Column("fulfillment_strategy", sa.String(50), nullable=True))
    op.add_column("order_items", sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("order_items", sa.Column("supplier_order_id", sa.String(255), nullable=True))

    op.add_column("orders", sa.Column("tax_amount", sa.Numeric(10, 2), nullable=True))
    op.add_column("orders", sa.Column("refunded_amount", sa.Numeric(10, 2), nullable=True))
    op.add_column("orders", sa.Column("shipped_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("return_requested_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("return_reason", sa.Text, nullable=True))

    op.add_column("users", sa.Column("default_shipping_address", postgresql.JSON, nullable=True))

    # Orders that already left the warehouse were obviously bought from the
    # supplier - keep them out of the new "pending purchase" queue.
    op.execute(
        """
        UPDATE order_items SET purchased_at = order_items.created_at
        FROM orders
        WHERE orders.id = order_items.order_id
          AND orders.status IN ('shipped', 'delivered')
        """
    )
    op.execute("UPDATE orders SET shipped_at = updated_at WHERE status IN ('shipped', 'delivered')")
    op.execute("UPDATE orders SET delivered_at = updated_at WHERE status = 'delivered'")


def downgrade() -> None:
    op.drop_column("users", "default_shipping_address")
    for column in ("return_reason", "return_requested_at", "delivered_at", "shipped_at", "refunded_amount", "tax_amount"):
        op.drop_column("orders", column)
    for column in ("supplier_order_id", "purchased_at", "fulfillment_strategy"):
        op.drop_column("order_items", column)
