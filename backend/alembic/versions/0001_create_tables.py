"""テーブル4つを作り、カテゴリ6件を登録する

Revision ID: 0001
Revises:
Create Date: 2026-12-17
"""

import sqlalchemy as sa
from sqlalchemy.dialects import mysql

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

# 4テーブルすべてに、同じ文字コードと照合順序を指定する(DB 設計の4章)
OPTIONS = {"mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_0900_as_ci"}

CATEGORIES = ["主菜", "副菜", "汁物", "主食", "デザート", "その他"]


def upgrade() -> None:
    tiny = mysql.TINYINT(unsigned=True)
    small = mysql.SMALLINT(unsigned=True)
    big = mysql.BIGINT(unsigned=True)

    categories = op.create_table(
        "categories",
        sa.Column("id", tiny, primary_key=True, autoincrement=False),
        sa.Column("name", sa.String(20), nullable=False, unique=True),
        sa.Column("sort_order", tiny, nullable=False),
        **OPTIONS,
    )
    op.create_table(
        "recipes",
        sa.Column("id", big, primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("category_id", tiny, sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("description", sa.String(1000)),
        sa.Column("cook_minutes", small),
        sa.Column("servings", small),
        sa.Column("is_favorite", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("created_at", mysql.DATETIME(fsp=6), nullable=False),
        sa.Column("updated_at", mysql.DATETIME(fsp=6), nullable=False),
        **OPTIONS,
    )
    op.create_table(
        "ingredients",
        sa.Column("id", big, primary_key=True, autoincrement=True),
        sa.Column(
            "recipe_id", big, sa.ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("position", small, nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("quantity", sa.DECIMAL(7, 2)),
        sa.Column("unit", sa.String(10)),
        sa.Column("grams", sa.DECIMAL(7, 1)),
        sa.UniqueConstraint("recipe_id", "position", name="uq_ingredients_recipe_position"),
        **OPTIONS,
    )
    op.create_table(
        "steps",
        sa.Column("id", big, primary_key=True, autoincrement=True),
        sa.Column(
            "recipe_id", big, sa.ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("position", small, nullable=False),
        sa.Column("body", sa.String(500), nullable=False),
        sa.UniqueConstraint("recipe_id", "position", name="uq_steps_recipe_position"),
        **OPTIONS,
    )

    op.bulk_insert(
        categories,
        [{"id": i, "name": name, "sort_order": i} for i, name in enumerate(CATEGORIES, start=1)],
    )


def downgrade() -> None:
    op.drop_table("steps")
    op.drop_table("ingredients")
    op.drop_table("recipes")
    op.drop_table("categories")
