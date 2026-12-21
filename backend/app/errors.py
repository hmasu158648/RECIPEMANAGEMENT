"""エラーの応答を、API 設計の4章の形にそろえる。内部情報は、応答に出さない。"""

import logging
from typing import cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

NOT_FOUND_MESSAGE = "レシピが見つかりません"
SERVER_ERROR_MESSAGE = "サーバーでエラーが発生しました"
INVALID_MESSAGE = "入力が正しくありません"


class RecipeNotFoundError(Exception):
    """指定した番号のレシピがない。"""


class InputError(Exception):
    """DB を調べて分かった入力の誤り(例: 登録されていないカテゴリ)。"""

    def __init__(self, field: str, message: str):
        self.field = field
        self.message = message


def _field(location: tuple) -> str:
    # ("body", "ingredients", 0, "quantity") -> "ingredients.0.quantity"
    return ".".join(str(part) for part in location[1:])


def _message(error: dict) -> str:
    # 自分で書いた検査は、日本語の文章を ValueError で渡す。それ以外は、共通の文章にする
    if error.get("type") == "value_error":
        return str(error["msg"]).removeprefix("Value error, ")
    return INVALID_MESSAGE


# Starlette の add_exception_handler は、引数の型を Exception と決めているため、
# 受け取ったあとで、本来の型に絞る(cast)。
async def handle_validation_error(request: Request, exc: Exception) -> JSONResponse:
    errors = cast(RequestValidationError, exc).errors()
    # {id} が正の整数でない(0、-1、abc、1.5 など)ときは、422 ではなく 404
    if any(error["loc"][0] == "path" for error in errors):
        return JSONResponse(status_code=404, content={"message": NOT_FOUND_MESSAGE})
    body = [{"field": _field(error["loc"]), "message": _message(error)} for error in errors]
    return JSONResponse(status_code=422, content={"errors": body})


async def handle_not_found(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(status_code=404, content={"message": NOT_FOUND_MESSAGE})


async def handle_input_error(request: Request, exc: Exception) -> JSONResponse:
    error = cast(InputError, exc)
    return JSONResponse(
        status_code=422, content={"errors": [{"field": error.field, "message": error.message}]}
    )


async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
    # 詳しい内容はログにだけ残す
    logger.exception("想定外のエラー")
    return JSONResponse(status_code=500, content={"message": SERVER_ERROR_MESSAGE})


def install(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(RecipeNotFoundError, handle_not_found)
    app.add_exception_handler(InputError, handle_input_error)
    app.add_exception_handler(Exception, handle_unexpected)
