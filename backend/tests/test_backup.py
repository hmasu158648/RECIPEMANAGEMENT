"""レコードの控えと復元(scripts/backup.py)のテスト。"""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from scripts.backup import BackupError, dump, restore
from scripts.load_samples import SAMPLES_FILE, load


@pytest.fixture
def saved(client: TestClient, test_engine: Engine) -> dict[str, Any]:
    """見本のレシピを登録した DB の控え。実際と同じく、一度 JSON の文字にする。"""

    def call(method: str, path: str, body: Any = None) -> Any:
        response = client.request(method, path, json=body)
        response.raise_for_status()
        return response.json() if response.content else None

    load(call, json.loads(SAMPLES_FILE.read_text(encoding="utf-8")))
    with test_engine.connect() as connection:
        return json.loads(json.dumps(dump(connection), ensure_ascii=False))


def delete_all(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM recipes"))


def test_restore_brings_back_everything_including_ids_and_dates(client, test_engine, saved):
    before = client.get("/api/recipes").json()
    detail = client.get(f"/api/recipes/{before[0]['id']}").json()
    delete_all(test_engine)

    with test_engine.begin() as connection:
        restored = restore(connection, saved)

    assert restored["recipes"] == len(before) > 0
    assert client.get("/api/recipes").json() == before
    assert client.get(f"/api/recipes/{before[0]['id']}").json() == detail
    with test_engine.connect() as connection:
        assert dump(connection) == saved


def test_recipe_can_be_added_after_restore(client, test_engine, saved):
    delete_all(test_engine)
    with test_engine.begin() as connection:
        restore(connection, saved)
    largest = max(row["id"] for row in saved["tables"]["recipes"])

    response = client.post(
        "/api/recipes",
        json={
            "name": "追加",
            "category_id": 1,
            "ingredients": [{"name": "水"}],
            "steps": [{"body": "煮る"}],
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["id"] > largest


def test_restore_refuses_when_recipes_exist(client, test_engine, saved):
    with (
        pytest.raises(BackupError, match="すでにレシピがある"),
        test_engine.begin() as connection,
    ):
        restore(connection, saved)
    with test_engine.connect() as connection:
        assert dump(connection) == saved


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"schema": "9999"}, "テーブルの版が違う"),
        ({"format": 0}, "形式が違う"),
        ({"tables": {}}, "テーブルが足りない"),
        ({"counts": {}}, "件数が控えと違う"),
    ],
)
def test_bad_backup_leaves_db_empty(client, test_engine, saved, change, message):
    delete_all(test_engine)
    with pytest.raises(BackupError, match=message), test_engine.begin() as connection:
        restore(connection, {**saved, **change})
    assert client.get("/api/recipes").json() == []
    assert len(client.get("/api/categories").json()) == 6
