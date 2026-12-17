"""レシピの処理。DB の読み書きは、ここに集める。"""

import re
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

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


SORTS = ("newest", "oldest", "name", "cook_minutes")
MAX_QUERY_LENGTH = 100


def _search_terms(q: str | None) -> list[str]:
    """検索の言葉を、空白(全角・半角)で分ける。言葉がなければ、空のリスト。"""
    if q is None:
        return []
    if len(q) > MAX_QUERY_LENGTH:
        raise InputError("q", f"検索の言葉は{MAX_QUERY_LENGTH}文字以内で入力してください")
    return [term for term in re.split(r"\s+", q) if term]  # \s は、全角の空白も含む


def _order_by(sort: str):
    # どの並び順でも、同じ値のときは、新しい順(created_at の降順、同じなら id の降順)
    newest = (Recipe.created_at.desc(), Recipe.id.desc())
    if sort == "newest":
        return newest
    if sort == "oldest":
        return (Recipe.created_at.asc(), Recipe.id.asc())
    if sort == "name":
        return (Recipe.name.asc(), *newest)  # 並びは、DB の照合順序による
    # 調理時間が短い順。未入力(NULL)は最後
    return (Recipe.cook_minutes.is_(None), Recipe.cook_minutes.asc(), *newest)


def list_recipes(
    session: Session,
    q: str | None = None,
    category_id: int | None = None,
    favorite: bool = False,
    sort: str = "newest",
) -> list[Recipe]:
    if sort not in SORTS:
        raise InputError("sort", "並び順は、newest、oldest、name、cook_minutes のどれかにしてください")

    conditions = []
    for term in _search_terms(q):
        # autoescape: %、_ と、エスケープ文字そのものを、ただの文字にする
        conditions.append(
            or_(
                Recipe.name.contains(term, autoescape=True),
                Recipe.ingredients.any(Ingredient.name.contains(term, autoescape=True)),
            )
        )
    if category_id is not None:
        conditions.append(Recipe.category_id == category_id)
    if favorite:
        conditions.append(Recipe.is_favorite.is_(True))

    statement = (
        select(Recipe)
        .where(*conditions)
        .options(joinedload(Recipe.category))
        .order_by(*_order_by(sort))
    )
    return list(session.scalars(statement).all())
