"""レシピの API(F-01、F-03)。"""

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app import services
from app.db import get_session
from app.schemas import RecipeIn, RecipeOut

router = APIRouter(prefix="/api/recipes")

# BIGINT UNSIGNED の最大値。これを超える番号は、DB に渡さず、「見つかりません」にする
RecipeId = Path(ge=1, le=18446744073709551615)


@router.post("", status_code=201, response_model=RecipeOut)
def create_recipe(data: RecipeIn, session: Session = Depends(get_session)):
    """レシピの登録。"""
    return services.create_recipe(session, data)


@router.get("/{recipe_id}", response_model=RecipeOut)
def get_recipe(recipe_id: int = RecipeId, session: Session = Depends(get_session)):
    """レシピの詳細。"""
    return services.get_recipe(session, recipe_id)
