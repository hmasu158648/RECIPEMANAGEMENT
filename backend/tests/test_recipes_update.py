"""編集・削除・お気に入り・書き出しのテスト(F-04、F-05、F-07、F-09)。"""

import pytest
from sqlalchemy import text

from app import services

OLD = "2026-01-02 03:04:05"


def body(**changes):
    data = {
        "name": "肉じゃが",
        "category_id": 1,
        "description": "煮物",
        "cook_minutes": 30,
        "servings": 2,
        "ingredients": [
            {"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450},
            {"name": "牛肉", "quantity": 200, "unit": "g"},
        ],
        "steps": [{"body": "切る"}, {"body": "煮る"}],
    }
    data.update(changes)
    return data


def create(client, **changes):
    response = client.post("/api/recipes", json=body(**changes))
    assert response.status_code == 201
    return response.json()


def make_old(test_engine, recipe_id):
    """作成日と更新日を、過去の日時にして、あとの変化を見分けやすくする。"""
    with test_engine.begin() as connection:
        connection.execute(
            text("UPDATE recipes SET created_at = :d, updated_at = :d WHERE id = :id"),
            {"d": OLD, "id": recipe_id},
        )


def count(test_engine, table):
    with test_engine.connect() as connection:
        return connection.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar()


# ---------- 編集(PUT) ----------


def test_update_replaces_all_fields_ingredients_and_steps(client):
    recipe = create(client)
    changed = body(
        name="肉豆腐",
        category_id=2,
        description=None,
        cook_minutes=None,
        servings=4,
        ingredients=[{"name": "豆腐", "quantity": 1, "unit": "丁"}],
        steps=[{"body": "温める"}, {"body": "盛る"}, {"body": "食べる"}],
    )

    response = client.put(f"/api/recipes/{recipe['id']}", json=changed)

    assert response.status_code == 200
    updated = response.json()
    assert updated["name"] == "肉豆腐"
    assert updated["category"] == {"id": 2, "name": "副菜"}
    assert updated["description"] is None
    assert updated["cook_minutes"] is None
    assert updated["servings"] == 4
    assert updated["ingredients"] == [{"name": "豆腐", "quantity": 1, "unit": "丁", "grams": None}]
    assert [s["body"] for s in updated["steps"]] == ["温める", "盛る", "食べる"]
    assert client.get(f"/api/recipes/{recipe['id']}").json() == updated


def test_update_changes_only_updated_at_and_keeps_created_at_and_favorite(client, test_engine):
    recipe = create(client)
    make_old(test_engine, recipe["id"])
    client.patch(f"/api/recipes/{recipe['id']}/favorite", json={"is_favorite": True})

    updated = client.put(f"/api/recipes/{recipe['id']}", json=body(name="直した")).json()

    assert updated["created_at"] == "2026-01-02T03:04:05Z"
    assert updated["updated_at"] != "2026-01-02T03:04:05Z"
    assert updated["is_favorite"] is True


def test_update_can_keep_the_same_positions_without_conflict(client):
    recipe = create(client)

    response = client.put(f"/api/recipes/{recipe['id']}", json=body())  # 同じ番号の行を、入れ替える

    assert response.status_code == 200
    assert [s["body"] for s in response.json()["steps"]] == ["切る", "煮る"]


def test_update_with_invalid_input_is_422_and_changes_nothing(client):
    recipe = create(client)

    response = client.put(f"/api/recipes/{recipe['id']}", json=body(name="", steps=[]))
    unknown_category = client.put(f"/api/recipes/{recipe['id']}", json=body(category_id=99))

    assert {e["field"] for e in response.json()["errors"]} == {"name", "steps"}
    assert unknown_category.json()["errors"][0]["field"] == "category_id"
    assert client.get(f"/api/recipes/{recipe['id']}").json() == recipe


def test_update_failure_halfway_rolls_back_to_the_original(client, monkeypatch):
    recipe = create(client)

    def broken(**kwargs):
        raise RuntimeError("途中で失敗した")

    monkeypatch.setattr(services, "Step", broken)  # 材料を入れ替えたあと、手順の追加で失敗させる
    with pytest.raises(RuntimeError):
        client.put(f"/api/recipes/{recipe['id']}", json=body(name="失敗する編集"))
    monkeypatch.undo()

    assert client.get(f"/api/recipes/{recipe['id']}").json() == recipe


@pytest.mark.parametrize("recipe_id", ["99999", "0", "-1", "abc", "1.5"])
def test_update_of_an_unknown_or_invalid_id_is_404(client, recipe_id):
    response = client.put(f"/api/recipes/{recipe_id}", json=body())

    assert response.status_code == 404
    assert response.json() == {"message": "レシピが見つかりません"}


# ---------- 削除(DELETE) ----------


def test_delete_removes_the_recipe_with_its_ingredients_and_steps(client, test_engine):
    keep = create(client, name="残す")
    gone = create(client, name="消す")

    response = client.delete(f"/api/recipes/{gone['id']}")

    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"/api/recipes/{gone['id']}").status_code == 404
    assert [r["name"] for r in client.get("/api/recipes").json()] == ["残す"]
    assert count(test_engine, "ingredients") == 2  # 残したレシピの分だけ
    assert count(test_engine, "steps") == 2
    assert client.get(f"/api/recipes/{keep['id']}").status_code == 200


@pytest.mark.parametrize("recipe_id", ["99999", "0", "abc"])
def test_delete_of_an_unknown_or_invalid_id_is_404(client, recipe_id):
    assert client.delete(f"/api/recipes/{recipe_id}").status_code == 404


# ---------- お気に入り(PATCH) ----------


def test_favorite_can_be_turned_on_and_off_and_updated_at_does_not_change(client, test_engine):
    recipe = create(client)
    make_old(test_engine, recipe["id"])

    on = client.patch(f"/api/recipes/{recipe['id']}/favorite", json={"is_favorite": True})
    detail_on = client.get(f"/api/recipes/{recipe['id']}").json()
    off = client.patch(f"/api/recipes/{recipe['id']}/favorite", json={"is_favorite": False})
    detail_off = client.get(f"/api/recipes/{recipe['id']}").json()

    assert on.status_code == 200
    assert on.json() == {"id": recipe["id"], "is_favorite": True}
    assert off.json() == {"id": recipe["id"], "is_favorite": False}
    assert detail_on["is_favorite"] is True
    assert detail_off["is_favorite"] is False
    for detail in (detail_on, detail_off):
        assert detail["updated_at"] == "2026-01-02T03:04:05Z"  # 更新日は変わらない


def test_favorite_is_reflected_in_the_favorite_filter(client):
    recipe = create(client)
    create(client, name="ふつう")

    client.patch(f"/api/recipes/{recipe['id']}/favorite", json={"is_favorite": True})

    found = client.get("/api/recipes", params={"favorite": "true"}).json()
    assert [r["name"] for r in found] == ["肉じゃが"]


@pytest.mark.parametrize(
    "payload", [{}, {"is_favorite": "true"}, {"is_favorite": 1}, {"is_favorite": None}]
)
def test_favorite_requires_true_or_false(client, payload):
    recipe = create(client)

    response = client.patch(f"/api/recipes/{recipe['id']}/favorite", json=payload)

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "is_favorite"


@pytest.mark.parametrize("recipe_id", ["99999", "0", "abc"])
def test_favorite_of_an_unknown_or_invalid_id_is_404(client, recipe_id):
    response = client.patch(f"/api/recipes/{recipe_id}/favorite", json={"is_favorite": True})

    assert response.status_code == 404


# ---------- 書き出し(GET /export) ----------


def test_export_is_not_taken_as_an_id_and_empty_is_an_empty_array(client):
    response = client.get("/api/recipes/export")

    assert response.status_code == 200
    assert response.json() == []


def test_export_has_every_recipe_oldest_first_without_ids_and_dates(client):
    first = create(client, name="古い")
    create(
        client, name="新しい", category_id=3, ingredients=[{"name": "水"}], steps=[{"body": "注ぐ"}]
    )
    client.patch(f"/api/recipes/{first['id']}/favorite", json={"is_favorite": True})

    response = client.get("/api/recipes/export")

    assert response.status_code == 200
    assert response.json() == [
        {
            "name": "古い",
            "category": "主菜",
            "description": "煮物",
            "cook_minutes": 30,
            "servings": 2,
            "is_favorite": True,
            "ingredients": [
                {"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450},
                {"name": "牛肉", "quantity": 200, "unit": "g", "grams": None},
            ],
            "steps": [{"body": "切る"}, {"body": "煮る"}],
        },
        {
            "name": "新しい",
            "category": "汁物",
            "description": "煮物",
            "cook_minutes": 30,
            "servings": 2,
            "is_favorite": False,
            "ingredients": [{"name": "水", "quantity": None, "unit": None, "grams": None}],
            "steps": [{"body": "注ぐ"}],
        },
    ]


def test_export_ignores_search_parameters(client):
    create(client, name="A")
    create(client, name="B")

    response = client.get("/api/recipes/export", params={"q": "A", "favorite": "true"})

    assert [r["name"] for r in response.json()] == ["A", "B"]
