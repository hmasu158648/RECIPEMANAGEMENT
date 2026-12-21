"""レシピの API(F-01、F-03)。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app import services
from app.db import get_session
from app.schemas import ExportRecipe, FavoriteIn, FavoriteOut, RecipeIn, RecipeListItem, RecipeOut

router = APIRouter(prefix="/api/recipes")

# BIGINT UNSIGNED の最大値。これを超える番号は、DB に渡さず、「見つかりません」にする
RecipeId = Annotated[int, Path(ge=1, le=18446744073709551615)]
SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=list[RecipeListItem])
def list_recipes(
    session: SessionDep,
    q: Annotated[str | None, Query(description="検索の言葉(空白で区切ると、すべてを含む)")] = None,
    category_id: int | None = None,
    favorite: bool = False,
    sort: str = "newest",
):
    """レシピの一覧・検索・絞り込み・並び替え。ページ分けはしない。"""
    return services.list_recipes(session, q, category_id, favorite, sort)


@router.post("", status_code=201, response_model=RecipeOut)
def create_recipe(data: RecipeIn, session: SessionDep):
    """レシピの登録。"""
    return services.create_recipe(session, data)


# 注意: "/export" は、"/{recipe_id}" より先に定義する(後だと、番号として扱われてしまう)
@router.get("/export", response_model=list[ExportRecipe])
def export_recipes(session: SessionDep):
    """全レシピの書き出し(古い順)。検索や絞り込みには影響されない。"""
    return services.export_recipes(session)


@router.get("/{recipe_id}", response_model=RecipeOut)
def get_recipe(recipe_id: RecipeId, session: SessionDep):
    """レシピの詳細。"""
    return services.get_recipe(session, recipe_id)


@router.put("/{recipe_id}", response_model=RecipeOut)
def update_recipe(data: RecipeIn, recipe_id: RecipeId, session: SessionDep):
    """レシピの編集。材料と手順は、全部を入れ替える。"""
    return services.update_recipe(session, recipe_id, data)


@router.delete("/{recipe_id}", status_code=204)
def delete_recipe(recipe_id: RecipeId, session: SessionDep):
    """レシピの削除。"""
    services.delete_recipe(session, recipe_id)


@router.patch("/{recipe_id}/favorite", response_model=FavoriteOut)
def set_favorite(data: FavoriteIn, recipe_id: RecipeId, session: SessionDep):
    """お気に入りの切り替え。更新日は変えない。"""
    return services.set_favorite(session, recipe_id, data.is_favorite)
