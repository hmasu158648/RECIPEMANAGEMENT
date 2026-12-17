"""エラーの形のテスト(API 設計の4章)。DB を使わない、テスト用の小さなアプリで確認する。"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, field_validator

from app import errors
from app.errors import RecipeNotFoundError


class Body(BaseModel):
    name: str
    count: int

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("レシピ名を入力してください")
        return value


def make_client() -> TestClient:
    sample = FastAPI()
    errors.install(sample)

    @sample.get("/items/{item_id}")
    def get_item(item_id: int):
        if item_id != 1:
            raise RecipeNotFoundError
        return {"id": item_id}

    @sample.post("/items")
    def create_item(body: Body):
        return body

    @sample.get("/boom")
    def boom():
        raise RuntimeError("内部の情報: password=xxx")

    # 想定外のエラーは、テストでも例外を投げ直さず、500 の応答として受け取る
    return TestClient(sample, raise_server_exceptions=False)


def test_missing_item_is_404():
    response = make_client().get("/items/2")

    assert response.status_code == 404
    assert response.json() == {"message": "レシピが見つかりません"}


@pytest.mark.parametrize("bad_id", ["abc", "1.5", "-1x"])
def test_id_that_is_not_an_integer_is_404(bad_id):
    response = make_client().get(f"/items/{bad_id}")

    assert response.status_code == 404
    assert response.json() == {"message": "レシピが見つかりません"}


def test_invalid_input_is_422_with_field_and_message():
    response = make_client().post("/items", json={"name": "   ", "count": "x"})

    assert response.status_code == 422
    errors_ = {item["field"]: item["message"] for item in response.json()["errors"]}
    assert errors_["name"] == "レシピ名を入力してください"
    assert errors_["count"] == "入力が正しくありません"


def test_unexpected_error_is_500_without_internal_details():
    response = make_client().get("/boom")

    assert response.status_code == 500
    assert response.json() == {"message": "サーバーでエラーが発生しました"}
    assert "password" not in response.text
