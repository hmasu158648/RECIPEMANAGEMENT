"""POST /api/recipes と GET /api/recipes/{id} のテスト(F-01、F-03)。"""

import json
import re

import pytest
from sqlalchemy import text

ISO_SECONDS_Z = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def valid(**changes):
    body = {
        "name": "肉じゃが",
        "category_id": 1,
        "description": None,
        "cook_minutes": 30,
        "servings": 2,
        "ingredients": [{"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450}],
        "steps": [{"body": "材料を切る"}],
    }
    body.update(changes)
    return body


def errors_of(response):
    assert response.status_code == 422
    return {e["field"]: e["message"] for e in response.json()["errors"]}


# ---------- 登録できる場合 ----------


def test_create_returns_201_and_the_saved_recipe(client):
    response = client.post("/api/recipes", json=valid(description="  煮物  "))

    assert response.status_code == 201
    body = response.json()
    assert body["id"] >= 1
    assert body["name"] == "肉じゃが"
    assert body["category"] == {"id": 1, "name": "主菜"}
    assert body["description"] == "煮物"  # 前後の空白は除く
    assert body["cook_minutes"] == 30
    assert body["servings"] == 2
    assert body["is_favorite"] is False
    assert body["ingredients"] == [
        {"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450}
    ]
    assert body["steps"] == [{"body": "材料を切る"}]


def test_text_is_trimmed_including_full_width_spaces_and_blank_optional_text_becomes_null(client):
    body = client.post(
        "/api/recipes",
        json=valid(
            name="　肉じゃが　",
            description="   ",
            ingredients=[{"name": " 牛肉 "}],
            steps=[{"body": "　煮る "}],
        ),
    ).json()

    assert body["name"] == "肉じゃが"
    assert body["description"] is None
    assert body["ingredients"][0]["name"] == "牛肉"
    assert body["steps"] == [{"body": "煮る"}]


def test_optional_fields_can_be_omitted(client):
    body = client.post(
        "/api/recipes",
        json={
            "name": "水",
            "category_id": 6,
            "ingredients": [{"name": "水"}],
            "steps": [{"body": "注ぐ"}],
        },
    ).json()

    assert body["description"] is None
    assert body["cook_minutes"] is None
    assert body["servings"] is None


def test_dates_are_utc_seconds_with_z_and_equal_right_after_creation(client):
    body = client.post("/api/recipes", json=valid()).json()

    assert ISO_SECONDS_Z.match(body["created_at"])
    assert body["created_at"] == body["updated_at"]


def test_quantity_and_grams_are_json_numbers_and_null_when_empty(client):
    ingredients = [
        {"name": "砂糖", "quantity": 0.5, "unit": "大さじ", "grams": 4.5},
        {"name": "塩", "unit": "少々"},
        {"name": "水"},
    ]

    body = client.post("/api/recipes", json=valid(ingredients=ingredients)).json()

    assert body["ingredients"] == [
        {"name": "砂糖", "quantity": 0.5, "unit": "大さじ", "grams": 4.5},
        {"name": "塩", "quantity": None, "unit": "少々", "grams": None},
        {"name": "水", "quantity": None, "unit": None, "grams": None},
    ]


def test_ingredients_and_steps_keep_the_sent_order(client):
    ingredients = [{"name": f"材料{i}"} for i in (3, 1, 2)]
    steps = [{"body": f"手順{i}"} for i in (2, 3, 1)]

    body = client.post("/api/recipes", json=valid(ingredients=ingredients, steps=steps)).json()

    assert [x["name"] for x in body["ingredients"]] == ["材料3", "材料1", "材料2"]
    assert [x["body"] for x in body["steps"]] == ["手順2", "手順3", "手順1"]


def test_is_favorite_in_the_request_is_ignored(client):
    body = client.post("/api/recipes", json=valid(is_favorite=True)).json()

    assert body["is_favorite"] is False


def test_same_name_can_be_registered_twice(client):
    first = client.post("/api/recipes", json=valid()).json()
    second = client.post("/api/recipes", json=valid()).json()

    assert first["id"] != second["id"]


def test_limits_are_accepted_at_the_boundary(client):
    body = valid(
        name="あ" * 100,
        description="い" * 1000,
        cook_minutes=1440,
        servings=100,
        ingredients=[{"name": "う" * 100, "quantity": 99999.99, "unit": "g", "grams": 999999.9}]
        * 50,
        steps=[{"body": "え" * 500}] * 50,
    )

    assert client.post("/api/recipes", json=body).status_code == 201


def test_detail_returns_the_same_content(client):
    created = client.post("/api/recipes", json=valid()).json()

    response = client.get(f"/api/recipes/{created['id']}")

    assert response.status_code == 200
    assert response.json() == created


# ---------- 登録できない場合 ----------


@pytest.mark.parametrize(
    ("changes", "field", "message"),
    [
        ({"name": ""}, "name", "レシピ名を入力してください"),
        ({"name": "　 　"}, "name", "レシピ名を入力してください"),  # 空白だけ(全角を含む)は、空
        ({"name": "あ" * 101}, "name", "100文字以内"),
        ({"category_id": None}, "category_id", "カテゴリを選んでください"),
        ({"category_id": 99}, "category_id", "登録されていないカテゴリです"),
        ({"description": "あ" * 1001}, "description", "1000文字以内"),
        ({"cook_minutes": 0}, "cook_minutes", "1〜1440の整数"),
        ({"cook_minutes": 1441}, "cook_minutes", "1〜1440の整数"),
        ({"cook_minutes": 1.5}, "cook_minutes", "1〜1440の整数"),
        ({"cook_minutes": "30"}, "cook_minutes", "1〜1440の整数"),
        ({"servings": 0}, "servings", "1〜100の整数"),
        ({"servings": 101}, "servings", "1〜100の整数"),
        ({"ingredients": []}, "ingredients", "1〜50件"),
        ({"ingredients": [{"name": "水"}] * 51}, "ingredients", "1〜50件"),
        ({"steps": []}, "steps", "1〜50件"),
        ({"steps": [{"body": "混ぜる"}] * 51}, "steps", "1〜50件"),
        ({"steps": [{"body": "あ" * 501}]}, "steps.0.body", "500文字以内"),
        ({"steps": [{"body": " "}]}, "steps.0.body", "手順を入力してください"),
        ({"ingredients": [{"name": "あ" * 101}]}, "ingredients.0.name", "100文字以内"),
        ({"ingredients": [{"name": " "}]}, "ingredients.0.name", "材料名を入力してください"),
        (
            {"ingredients": [{"name": "水", "unit": "リットル"}]},
            "ingredients.0.unit",
            "一覧から選んで",
        ),
    ],
)
def test_invalid_input_is_422_with_the_field_and_a_reason(client, changes, field, message):
    response = client.post("/api/recipes", json=valid(**changes))

    assert message in errors_of(response)[field]


def test_missing_required_fields_say_which_are_missing(client):
    response = client.post("/api/recipes", json={})

    assert set(errors_of(response)) == {"name", "category_id", "ingredients", "steps"}


@pytest.mark.parametrize(
    ("quantity", "grams"),
    [(0, 1), (-1, 1), (100000, 1), (1.001, 1), (1, 0), (1, -1), (1, 1000000), (1, 1.01), ("1", 1)],
)
def test_quantity_and_grams_out_of_range_are_rejected(client, quantity, grams):
    ingredients = [{"name": "水", "quantity": quantity, "unit": "g", "grams": grams}]

    response = client.post("/api/recipes", json=valid(ingredients=ingredients))

    assert response.status_code == 422
    assert set(errors_of(response)) <= {"ingredients.0.quantity", "ingredients.0.grams"}


@pytest.mark.parametrize(
    ("ingredient", "field", "message"),
    [
        ({"quantity": 1, "unit": "少々"}, "ingredients.0.quantity", "数量は空にしてください"),
        ({"quantity": 1, "unit": "適量"}, "ingredients.0.quantity", "数量は空にしてください"),
        ({"quantity": 1}, "ingredients.0.unit", "単位を選んでください"),
        ({"unit": "g"}, "ingredients.0.quantity", "数量を入力してください"),
    ],
)
def test_quantity_and_unit_combinations_that_are_not_allowed(client, ingredient, field, message):
    body = valid(ingredients=[{"name": "水", **ingredient}])

    assert errors_of(client.post("/api/recipes", json=body))[field] == message


def test_a_rejected_request_registers_nothing(client, test_engine):
    client.post("/api/recipes", json=valid(steps=[]))
    client.post("/api/recipes", json=valid(category_id=99))

    with test_engine.connect() as connection:
        assert connection.execute(text("SELECT COUNT(*) FROM recipes")).scalar() == 0


# ---------- 存在しない番号 ----------


@pytest.mark.parametrize("recipe_id", ["99999", "0", "-1", "abc", "1.5", "18446744073709551616"])
def test_detail_of_an_unknown_or_invalid_id_is_404(client, recipe_id):
    response = client.get(f"/api/recipes/{recipe_id}")

    assert response.status_code == 404
    assert response.json() == {"message": "レシピが見つかりません"}


# ---------- 安全 ----------


def test_json_body_sent_as_text_plain_is_rejected(client):
    response = client.post(
        "/api/recipes", content=json.dumps(valid()), headers={"Content-Type": "text/plain"}
    )

    assert response.status_code == 422


def test_script_tags_are_stored_as_plain_text_and_returned_as_json(client):
    name = "<script>alert('xss')</script>"

    created = client.post("/api/recipes", json=valid(name=name))
    detail = client.get(f"/api/recipes/{created.json()['id']}")

    assert detail.json()["name"] == name
    assert detail.headers["content-type"].startswith("application/json")


def test_sql_in_input_is_just_text(client):
    name = "'; DROP TABLE recipes; --"

    created = client.post("/api/recipes", json=valid(name=name)).json()

    assert client.get(f"/api/recipes/{created['id']}").json()["name"] == name
    assert client.post("/api/recipes", json=valid()).status_code == 201  # テーブルは無事
