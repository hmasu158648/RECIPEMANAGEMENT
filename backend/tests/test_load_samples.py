"""見本のレシピと、登録するスクリプト(scripts/load_samples.py)のテスト。"""

import json

import pytest

from scripts.load_samples import SAMPLES_FILE, LoadError, load

SAMPLES = json.loads(SAMPLES_FILE.read_text(encoding="utf-8"))


def caller(client, fail_at=None):
    """テスト用の API を呼ぶ関数。fail_at 回目の登録は、わざと失敗させる。"""
    posts = 0

    def call(method, path, body=None):
        nonlocal posts
        if method == "POST":
            posts += 1
            if posts == fail_at:
                raise LoadError("わざと失敗")
        response = client.request(method, path, json=body)
        if response.is_error:
            raise LoadError(f"{response.status_code}: {response.text}")
        return response.json() if response.content else None

    return call


def test_samples_are_loaded_exactly_as_written(client):
    assert load(caller(client), SAMPLES) == len(SAMPLES)

    # 書き出すと、見本のファイルと同じ内容(順番とお気に入りも)に戻る
    assert client.get("/api/recipes/export").json() == SAMPLES


def test_samples_use_every_category(client):
    categories = {c["name"] for c in client.get("/api/categories").json()}
    assert {s["category"] for s in SAMPLES} == categories


def test_second_run_stops_without_duplicates(client):
    load(caller(client), SAMPLES)

    with pytest.raises(LoadError, match="すでにレシピがある"):
        load(caller(client), SAMPLES)

    assert len(client.get("/api/recipes").json()) == len(SAMPLES)


def test_failure_in_the_middle_leaves_nothing(client):
    with pytest.raises(LoadError, match="取り消しました"):
        load(caller(client, fail_at=4), SAMPLES)

    assert client.get("/api/recipes").json() == []


def test_unknown_category_registers_nothing(client):
    with pytest.raises(LoadError, match="登録されていないカテゴリ"):
        load(caller(client), [*SAMPLES, {**SAMPLES[0], "category": "ない"}])

    assert client.get("/api/recipes").json() == []
