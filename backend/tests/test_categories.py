"""GET /api/categories と、移行(Alembic)で作った DB のテスト。"""

from sqlalchemy import text


def test_categories_in_display_order(client):
    response = client.get("/api/categories")

    assert response.status_code == 200
    assert response.json() == [
        {"id": 1, "name": "主菜"},
        {"id": 2, "name": "副菜"},
        {"id": 3, "name": "汁物"},
        {"id": 4, "name": "主食"},
        {"id": 5, "name": "デザート"},
        {"id": 6, "name": "その他"},
    ]


def test_all_tables_use_the_required_collation(test_engine):
    # 検索の文字の扱い(DB 設計の4章)の土台。4テーブルとも utf8mb4_0900_as_ci
    with test_engine.connect() as connection:
        rows = connection.execute(
            text(
                "SELECT table_name, table_collation FROM information_schema.tables "
                "WHERE table_schema = DATABASE() AND table_name <> 'alembic_version'"
            )
        ).all()

    assert {name.lower() for name, _ in rows} == {"categories", "recipes", "ingredients", "steps"}
    assert {collation for _, collation in rows} == {"utf8mb4_0900_as_ci"}
