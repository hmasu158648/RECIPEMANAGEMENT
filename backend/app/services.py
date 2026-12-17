"""レシピの処理。DB の読み書きは、ここに集める。"""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.errors import InputError, RecipeNotFoundError
from app.models import Category, Ingredient, Recipe, Step
from app.schemas import RecipeIn


def _now() -> datetime:
    # DB には、UTC の日時を、時差の情報なしで保存する
    return datetime.now(UTC).replace(tzinfo=None)


def get_recipe(session: Session, recipe_id: int) -> Recipe:
    recipe = session.scalars(
        select(Recipe)
        .where(Recipe.id == recipe_id)
        .options(selectinload(Recipe.ingredients), selectinload(Recipe.steps))
    ).one_or_none()
    if recipe is None:
        raise RecipeNotFoundError
    return recipe


def check_category(session: Session, category_id: int) -> None:
    if session.get(Category, category_id) is None:
        raise InputError("category_id", "登録されていないカテゴリです")


def create_recipe(session: Session, data: RecipeIn) -> Recipe:
    check_category(session, data.category_id)
    now = _now()  # 登録した直後は、作成日と更新日が同じ
    recipe = Recipe(
        name=data.name,
        category_id=data.category_id,
        description=data.description,
        cook_minutes=data.cook_minutes,
        servings=data.servings,
        is_favorite=False,
        created_at=now,
        updated_at=now,
        # 配列の順番が、そのまま表示の順番(position。1から)
        ingredients=[
            Ingredient(position=i, name=x.name, quantity=x.quantity, unit=x.unit, grams=x.grams)
            for i, x in enumerate(data.ingredients, start=1)
        ],
        steps=[Step(position=i, body=x.body) for i, x in enumerate(data.steps, start=1)],
    )
    # 追加と commit は、1つのトランザクション。途中で失敗したら、すべて取り消される
    session.add(recipe)
    session.commit()
    return get_recipe(session, recipe.id)
