"""API の入口。仕様は docs/design/api.md。"""

import logging
from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

from app import errors
from app.db import get_engine
from app.routers import categories, recipes

logger = logging.getLogger(__name__)

app = FastAPI(title="レシピ管理 API")
errors.install(app)
app.include_router(categories.router)
app.include_router(recipes.router)


@app.get("/api/health")
def health(engine: Annotated[Engine, Depends(get_engine)]) -> JSONResponse:
    """API が動いていて、DB に接続できるかを返す。"""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        # 詳しい内容はログにだけ残し、応答には含めない
        logger.exception("DB に接続できません")
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(content={"status": "ok"})
