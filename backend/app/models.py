"""テーブルの定義。仕様は docs/design/database.md の2章。"""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.dialects.mysql import BIGINT, DATETIME, SMALLINT, TINYINT
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy.types import DECIMAL, String

# 照合順序(文字の比べ方)は、4テーブルすべてに指定する(DB 設計の4章)
TABLE_OPTIONS = {
    "mysql_charset": "utf8mb4",
    "mysql_collate": "utf8mb4_0900_as_ci",
}

# 型の別名。UNSIGNED は、0以上だけを入れる印
TinyIntU = TINYINT(unsigned=True)
SmallIntU = SMALLINT(unsigned=True)
BigIntU = BIGINT(unsigned=True)


class Base(DeclarativeBase):
    pass


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = TABLE_OPTIONS

    id: Mapped[int] = mapped_column(TinyIntU, primary_key=True, autoincrement=False)
    name: Mapped[str] = mapped_column(String(20), unique=True)
    sort_order: Mapped[int] = mapped_column(TinyIntU)


class Recipe(Base):
    __tablename__ = "recipes"
    __table_args__ = TABLE_OPTIONS

    id: Mapped[int] = mapped_column(BigIntU, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100))
    # カテゴリは、レシピが使っている間は削除できない(外部キーの既定の動き)
    category_id: Mapped[int] = mapped_column(TinyIntU, ForeignKey("categories.id"))
    description: Mapped[str | None] = mapped_column(String(1000))
    cook_minutes: Mapped[int | None] = mapped_column(SmallIntU)
    servings: Mapped[int | None] = mapped_column(SmallIntU)
    is_favorite: Mapped[bool] = mapped_column(default=False)
    # 日時は UTC。自動更新(ON UPDATE)は付けず、API が設定する(DB 設計の2.2)
    created_at: Mapped[datetime] = mapped_column(DATETIME(fsp=6))
    updated_at: Mapped[datetime] = mapped_column(DATETIME(fsp=6))

    category: Mapped[Category] = relationship()
    ingredients: Mapped[list["Ingredient"]] = relationship(
        back_populates="recipe",
        order_by="Ingredient.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    steps: Mapped[list["Step"]] = relationship(
        back_populates="recipe",
        order_by="Step.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Ingredient(Base):
    __tablename__ = "ingredients"
    __table_args__ = (
        UniqueConstraint("recipe_id", "position", name="uq_ingredients_recipe_position"),
        TABLE_OPTIONS,
    )

    id: Mapped[int] = mapped_column(BigIntU, primary_key=True, autoincrement=True)
    recipe_id: Mapped[int] = mapped_column(BigIntU, ForeignKey("recipes.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(SmallIntU)
    name: Mapped[str] = mapped_column(String(100))
    quantity: Mapped[Decimal | None] = mapped_column(DECIMAL(7, 2))
    unit: Mapped[str | None] = mapped_column(String(10))
    grams: Mapped[Decimal | None] = mapped_column(DECIMAL(7, 1))

    recipe: Mapped[Recipe] = relationship(back_populates="ingredients")


class Step(Base):
    __tablename__ = "steps"
    __table_args__ = (
        UniqueConstraint("recipe_id", "position", name="uq_steps_recipe_position"),
        TABLE_OPTIONS,
    )

    id: Mapped[int] = mapped_column(BigIntU, primary_key=True, autoincrement=True)
    recipe_id: Mapped[int] = mapped_column(BigIntU, ForeignKey("recipes.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(SmallIntU)
    body: Mapped[str] = mapped_column(String(500))

    recipe: Mapped[Recipe] = relationship(back_populates="steps")
