"""カテゴリの API(F-06)。"""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Category
from app.schemas import CategoryOut

router = APIRouter(prefix="/api")


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(session: Annotated[Session, Depends(get_session)]):
    """カテゴリの一覧(表示順)。"""
    return session.scalars(select(Category).order_by(Category.sort_order)).all()
