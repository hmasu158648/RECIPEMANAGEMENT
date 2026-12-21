"""GET /api/recipes のテスト(F-02、F-06〜F-08、F-11)。"""

import pytest
from sqlalchemy import text


def add(client, name, ingredients=("水",), category_id=1, cook_minutes=None):
    body = {
        "name": name,
        "category_id": category_id,
        "cook_minutes": cook_minutes,
        "ingredients": [{"name": x} for x in ingredients],
        "steps": [{"body": "混ぜる"}],
    }
    response = client.post("/api/recipes", json=body)
    assert response.status_code == 201
    return response.json()["id"]


def names(response):
    assert response.status_code == 200
    return [item["name"] for item in response.json()]


def search(client, q, **params):
    return names(client.get("/api/recipes", params={"q": q, **params}))


def set_favorite(test_engine, recipe_id):
    # お気に入りの API は、このあとの PR で作る。ここでは、DB に直接書く
    with test_engine.begin() as connection:
        connection.execute(
            text("UPDATE recipes SET is_favorite = TRUE WHERE id = :id"), {"id": recipe_id}
        )


# ---------- 一覧 ----------


def test_empty_list_is_an_empty_array(client):
    response = client.get("/api/recipes")

    assert response.status_code == 200
    assert response.json() == []


def test_list_item_has_only_the_fields_for_the_list(client):
    recipe_id = add(client, "肉じゃが", cook_minutes=30)

    assert client.get("/api/recipes").json() == [
        {
            "id": recipe_id,
            "name": "肉じゃが",
            "category": {"id": 1, "name": "主菜"},
            "cook_minutes": 30,
            "is_favorite": False,
        }
    ]


def test_default_order_is_newest_first(client):
    for name in ("一番目", "二番目", "三番目"):
        add(client, name)

    assert names(client.get("/api/recipes")) == ["三番目", "二番目", "一番目"]


# ---------- 検索(F-08) ----------


def test_search_by_part_of_recipe_name_or_ingredient_name(client):
    add(client, "肉じゃが", ["じゃがいも", "牛肉"])
    add(client, "サラダ", ["レタス"])

    assert search(client, "じゃが") == ["肉じゃが"]  # レシピ名にも、材料名にも含まれる
    assert search(client, "レタス") == ["サラダ"]  # 材料名だけ
    assert search(client, "サラ") == ["サラダ"]  # レシピ名だけ
    assert search(client, "ステーキ") == []


def test_multiple_words_must_all_match_with_half_or_full_width_space(client):
    add(client, "鶏肉の炒め物", ["鶏肉", "玉ねぎ"])
    add(client, "鶏の唐揚げ", ["鶏肉"])
    add(client, "オニオンスープ", ["玉ねぎ"])

    assert search(client, "鶏肉 玉ねぎ") == ["鶏肉の炒め物"]
    assert search(client, "鶏肉　玉ねぎ") == ["鶏肉の炒め物"]  # 全角の空白
    assert search(client, "  鶏肉   玉ねぎ  ") == ["鶏肉の炒め物"]


def test_each_word_may_match_the_name_or_a_different_ingredient(client):
    add(client, "カレー", ["にんじん", "じゃがいも"])

    assert search(client, "カレー にんじん じゃがいも") == ["カレー"]
    assert search(client, "カレー たまねぎ") == []


def test_empty_or_blank_query_means_no_condition(client):
    add(client, "A")
    add(client, "B")

    assert sorted(search(client, "")) == ["A", "B"]
    assert sorted(search(client, "  　 ")) == ["A", "B"]


def test_query_over_100_characters_is_422(client):
    response = client.get("/api/recipes", params={"q": "あ" * 101})

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "q"


# 文字の扱い(DB 設計の4章の表)。(登録した名前, 検索の言葉, 当たるか)
@pytest.mark.parametrize(
    ("registered", "query", "found"),
    [
        ("卵", "たまご", False),
        ("たまご", "卵", False),
        ("たまご", "タマゴ", True),
        ("タマゴ", "たまご", True),
        ("Egg", "egg", True),
        ("egg", "EGG", True),
        ("Ｅｇｇ", "Egg", True),  # 全角の英字と半角の英字
        ("Egg", "Ｅｇｇ", True),
        ("タマネ", "ﾀﾏﾈ", True),  # 半角カナ(濁点なし)
        ("タマゴ", "ﾀﾏｺﾞ", False),  # 半角カナ(濁点つき)は、LIKE では一致しない
        ("じゃが", "じやが", True),  # 小書き文字は区別しない
        ("かぼちゃ", "かほちゃ", False),  # 濁点は区別する
    ],
)
def test_how_characters_are_compared(client, registered, query, found):
    add(client, registered)

    assert (search(client, query) == [registered]) is found


def test_percent_underscore_and_backslash_are_plain_characters(client):
    add(client, "100%の果汁")
    add(client, "100円のパン")
    add(client, "A_B")
    add(client, "AxB")
    add(client, "a\\b")
    add(client, "ab")

    assert search(client, "%") == ["100%の果汁"]
    assert search(client, "0%の") == ["100%の果汁"]
    assert search(client, "_") == ["A_B"]
    assert search(client, "A_B") == ["A_B"]
    assert search(client, "\\") == ["a\\b"]
    assert search(client, "a\\b") == ["a\\b"]


def test_sql_in_the_query_is_just_text(client):
    add(client, "肉じゃが")

    assert search(client, "' OR '1'='1") == []
    assert search(client, "'; DROP TABLE recipes; --") == []
    assert names(client.get("/api/recipes")) == ["肉じゃが"]


# ---------- 絞り込み(F-06、F-07) ----------


def test_filter_by_category(client):
    add(client, "主菜のA", category_id=1)
    add(client, "副菜のB", category_id=2)

    assert names(client.get("/api/recipes", params={"category_id": 2})) == ["副菜のB"]


def test_unknown_category_gives_an_empty_array(client):
    add(client, "A")

    response = client.get("/api/recipes", params={"category_id": 99})

    assert response.status_code == 200
    assert response.json() == []


def test_filter_favorites_only(client, test_engine):
    add(client, "ふつう")
    set_favorite(test_engine, add(client, "お気に入り"))

    assert names(client.get("/api/recipes", params={"favorite": "true"})) == ["お気に入り"]
    assert sorted(names(client.get("/api/recipes", params={"favorite": "false"}))) == [
        "お気に入り",
        "ふつう",
    ]
    assert sorted(names(client.get("/api/recipes"))) == ["お気に入り", "ふつう"]


def test_search_category_and_favorite_are_combined_with_and(client, test_engine):
    set_favorite(test_engine, add(client, "鶏の主菜", ["鶏肉"], category_id=1))
    add(client, "鶏の主菜(お気に入りでない)", ["鶏肉"], category_id=1)
    set_favorite(test_engine, add(client, "鶏の副菜", ["鶏肉"], category_id=2))
    set_favorite(test_engine, add(client, "豚の主菜", ["豚肉"], category_id=1))

    response = client.get(
        "/api/recipes", params={"q": "鶏肉", "category_id": 1, "favorite": "true"}
    )

    assert names(response) == ["鶏の主菜"]


# ---------- 並び替え(F-11) ----------


def test_sort_newest_and_oldest(client):
    for name in ("A", "B", "C"):
        add(client, name)

    assert names(client.get("/api/recipes", params={"sort": "newest"})) == ["C", "B", "A"]
    assert names(client.get("/api/recipes", params={"sort": "oldest"})) == ["A", "B", "C"]


def test_sort_by_name_ignores_case_and_kana_type_and_ties_are_newest_first(client):
    first = add(client, "さば")
    add(client, "あじ")
    add(client, "ウニ")
    second = add(client, "さば")  # 同じ名前

    response = client.get("/api/recipes", params={"sort": "name"})

    assert names(response) == ["あじ", "ウニ", "さば", "さば"]
    ids = [item["id"] for item in response.json()]
    assert ids[2:] == [second, first]  # 同じ名前は、新しい順


def test_sort_by_cook_minutes_puts_unset_last_and_ties_are_newest_first(client):
    add(client, "未入力A", cook_minutes=None)
    add(client, "30分A", cook_minutes=30)
    add(client, "5分", cook_minutes=5)
    add(client, "30分B", cook_minutes=30)
    add(client, "未入力B", cook_minutes=None)

    response = client.get("/api/recipes", params={"sort": "cook_minutes"})

    assert names(response) == ["5分", "30分B", "30分A", "未入力B", "未入力A"]


def test_sort_is_combined_with_search(client):
    add(client, "鶏の唐揚げ", ["鶏肉"], cook_minutes=40)
    add(client, "鶏の照り焼き", ["鶏肉"], cook_minutes=20)
    add(client, "豚の角煮", ["豚肉"], cook_minutes=10)

    response = client.get("/api/recipes", params={"q": "鶏肉", "sort": "cook_minutes"})

    assert names(response) == ["鶏の照り焼き", "鶏の唐揚げ"]


def test_invalid_sort_is_422(client):
    response = client.get("/api/recipes", params={"sort": "random"})

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "sort"
