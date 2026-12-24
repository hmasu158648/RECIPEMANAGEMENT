"""全レコードの控えを取る/戻す。scripts/aws.mjs が、EC2 の中で実行する。

使い方(backend フォルダで):
    python -m scripts.backup dump > 控え.json
    python -m scripts.backup restore < 控え.json

- 番号(ID)、作成日、更新日も、そのまま戻す。
- 復元は、レシピが1件もない DB にだけ行う。途中で失敗したら、入れた分をすべて取り消す。
- テーブルの版(Alembic の番号)が違う控えは、戻さない。
"""

import json
import sys
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Column, Connection, Table, delete, func, insert, select, text
from sqlalchemy.exc import SQLAlchemyError

from app.db import get_engine
from app.models import Base

FORMAT = 1
# 参照される側から順に並んでいる(カテゴリ → レシピ → 材料と手順)
TABLES: list[Table] = Base.metadata.sorted_tables


class BackupError(Exception):
    """控えや復元ができなかった理由。文章を、そのまま画面に出す。"""


def schema_version(connection: Connection) -> str:
    return connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()


def count(connection: Connection, table: Table) -> int:
    return connection.execute(select(func.count()).select_from(table)).scalar_one()


def to_json(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)  # 小数の誤差が出ないように、文字で保存する
    return value


def from_json(column: Column[Any], value: Any) -> Any:
    if value is None:
        return None
    python_type = column.type.python_type
    if python_type is datetime:
        return datetime.fromisoformat(value)
    return Decimal(value) if python_type is Decimal else value


def dump(connection: Connection) -> dict[str, Any]:
    """全レコードを読む。counts は、保存したファイルが欠けていないかを確かめるために使う。"""
    tables = {}
    for table in TABLES:
        rows = connection.execute(select(table).order_by(*table.primary_key)).mappings()
        tables[table.name] = [{k: to_json(v) for k, v in row.items()} for row in rows]
    return {
        "format": FORMAT,
        "schema": schema_version(connection),
        "counts": {table.name: count(connection, table) for table in TABLES},
        "tables": tables,
    }


def restore(connection: Connection, data: dict[str, Any]) -> dict[str, int]:
    """控えを入れ、テーブルごとの件数を返す。確定(commit)は、呼び出す側で行う。"""
    if data.get("format") != FORMAT:
        raise BackupError("控えの形式が違うため、復元しませんでした")
    if data["schema"] != schema_version(connection):
        raise BackupError("控えと DB で、テーブルの版が違うため、復元しませんでした")
    if data["tables"].keys() != {table.name for table in TABLES}:
        raise BackupError("控えのテーブルが足りないため、復元しませんでした")
    if count(connection, Base.metadata.tables["recipes"]):
        raise BackupError("すでにレシピがあるため、復元しませんでした")

    for table in TABLES:
        # カテゴリは移行(Alembic)で登録済みなので、控えのものに入れ替える
        connection.execute(delete(table))
        rows = [
            {name: from_json(table.columns[name], value) for name, value in row.items()}
            for row in data["tables"][table.name]
        ]
        if rows:
            connection.execute(insert(table), rows)

    restored = {table.name: count(connection, table) for table in TABLES}
    if restored != data["counts"]:
        raise BackupError("復元した件数が控えと違うため、取り消しました")
    return restored


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) == 2 else ""
    try:
        if mode == "dump":
            with get_engine().connect() as connection:
                content = json.dumps(dump(connection), ensure_ascii=False, indent=1)
            sys.stdout.buffer.write(content.encode("utf-8"))
        elif mode == "restore":
            data = json.loads(sys.stdin.buffer.read())
            with get_engine().begin() as connection:
                restored = restore(connection, data)
            print(f"控えから、レシピ {restored['recipes']}件を戻しました")
        else:
            print("使い方: python -m scripts.backup dump | restore", file=sys.stderr)
            return 2
    except BackupError as error:
        print(error, file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        # 文章には接続先が入ることがあるので、種類だけを出す
        print(f"DB の操作に失敗しました({type(error).__name__})", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
