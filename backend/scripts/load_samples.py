"""見本のレシピを、API を通して登録する。

使い方(backend フォルダで。先に API を起動しておく):
    .venv/Scripts/python.exe scripts/load_samples.py
    API の場所を変えるとき: 最後に --url http://127.0.0.1:8000 のように付ける

- レシピが1件でもあるときは、重複を防ぐため、何もせずに止まる。
- 途中で失敗したときは、この実行で登録した分だけを取り消す。
- 見本は samples/recipes.json。一覧の [書き出し](F-09)と同じ形。
- 作成日と更新日は、登録した日時になる。
"""

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

DEFAULT_URL = "http://127.0.0.1:8100"
SAMPLES_FILE = Path(__file__).resolve().parents[1] / "samples" / "recipes.json"
TIMEOUT_SECONDS = 10

# API を呼ぶ関数の形: (メソッド, パス, 送る内容) -> 応答の内容
Call = Callable[[str, str, Any], Any]


class LoadError(Exception):
    """登録できなかった理由。文章を、そのまま画面に出す。"""


def http_call(base_url: str) -> Call:
    """実際の API を呼ぶ関数を作る。"""

    def call(method: str, path: str, body: Any = None) -> Any:
        data = None if body is None else json.dumps(body).encode("utf-8")
        request = Request(
            base_url.rstrip("/") + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                content = response.read()
        except HTTPError as error:
            raise LoadError(f"API がエラーを返しました({method} {path}: {error.code})") from error
        except (URLError, TimeoutError) as error:
            raise LoadError(
                "API に接続できません。API が起動しているか、--url が正しいかを確認してください"
            ) from error
        return json.loads(content) if content else None

    return call


def load(call: Call, samples: list[dict[str, Any]]) -> int:
    """見本を登録し、件数を返す。書かれた順に登録するので、最後のものが一番新しくなる。"""
    if call("GET", "/api/recipes", None):
        raise LoadError("すでにレシピがあるため、登録しませんでした(重複を防ぐため)")

    # カテゴリは、ファイルでは名前、登録の API では番号
    category_ids = {c["name"]: c["id"] for c in call("GET", "/api/categories", None)}
    unknown = {s["category"] for s in samples} - category_ids.keys()
    if unknown:
        raise LoadError(f"登録されていないカテゴリがあります: {'、'.join(sorted(unknown))}")

    created: list[int] = []
    try:
        for sample in samples:
            body = {k: v for k, v in sample.items() if k not in ("category", "is_favorite")}
            recipe = call(
                "POST", "/api/recipes", {**body, "category_id": category_ids[sample["category"]]}
            )
            created.append(recipe["id"])
            # 登録の API は、お気に入りを受け付けないので、あとから付ける
            if sample["is_favorite"]:
                call("PATCH", f"/api/recipes/{recipe['id']}/favorite", {"is_favorite": True})
    except LoadError as error:
        try:
            for recipe_id in created:
                call("DELETE", f"/api/recipes/{recipe_id}", None)
        except LoadError:
            raise LoadError(
                f"{error}。途中まで登録した分を取り消せませんでした。一覧で確認してください"
            ) from error
        raise LoadError(f"{error}。この実行で登録した分は、取り消しました") from error
    return len(created)


def main() -> int:
    parser = argparse.ArgumentParser(description="見本のレシピを登録します")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"API の場所(省略時は {DEFAULT_URL})")
    args = parser.parse_args()

    samples = json.loads(SAMPLES_FILE.read_text(encoding="utf-8"))
    try:
        count = load(http_call(args.url), samples)
    except LoadError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"見本のレシピを {count}件 登録しました")
    return 0


if __name__ == "__main__":
    sys.exit(main())
