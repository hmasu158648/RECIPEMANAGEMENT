# API 設計

| 項目 | 内容 |
|---|---|
| 版 | 0.2 |
| 更新日 | 2026-12-11 |
| 状態 | 確認済み |
| 上位文書 | [要件定義書](../requirements/requirements.md) |

API は、画面とデータの受け渡し口です。入力の上限と組み合わせの規則は、[DB 設計](database.md)の3章を正とします。

## 1. 共通のルール
- URL は `/api` で始めます。送受信は JSON(UTF-8)です。
- 日時は UTC の ISO 8601 形式で、**秒まで**とし、末尾は **`Z`** にそろえます(例: `2026-12-11T01:23:45Z`)。小数の秒や `+00:00` は返しません。
- `quantity` と `grams` は、**JSON の数値**として返します(文字列にしません)。値がない場合は `null` です。
- 文字列は、前後の空白(全角を含む)を除いて保存します。任意の項目が空の場合は `null` にします。
- ログインはありません。

## 2. 一覧

| メソッドとパス | 内容 | 成功時 | 機能 |
|---|---|---|---|
| `GET /api/health` | 動作確認(DB への接続も確認) | 200 | |
| `GET /api/categories` | カテゴリの一覧(表示順) | 200 | F-06 |
| `GET /api/recipes` | レシピの一覧・検索・絞り込み | 200 | F-02、F-06〜F-08 |
| `GET /api/recipes/{id}` | レシピの詳細 | 200 | F-03 |
| `POST /api/recipes` | 登録 | 201 | F-01 |
| `PUT /api/recipes/{id}` | 編集 | 200 | F-04 |
| `DELETE /api/recipes/{id}` | 削除 | 204 | F-05 |
| `PATCH /api/recipes/{id}/favorite` | お気に入りの切り替え | 200 | F-07 |

## 3. 各 API

### 3.1 GET /api/health
DB に `SELECT 1` を実行して、接続できるかを確認します。

| 状態 | 応答の本文 | 場面 |
|---|---|---|
| 200 | `{"status": "ok"}` | DB に接続できる |
| 503 | `{"status": "unavailable"}` | DB に接続できない |

503 の応答には、エラーの内部情報を含めません。詳しい内容はサーバーのログに残します。

### 3.2 GET /api/categories
```json
[{"id": 1, "name": "主菜"}, {"id": 2, "name": "副菜"}]
```

### 3.3 GET /api/recipes
| パラメータ | 内容 |
|---|---|
| `q` | 検索の言葉(任意、100文字まで) |
| `category_id` | カテゴリの番号(任意) |
| `favorite` | `true` のとき、お気に入りだけ。省略か `false` は、すべて |

- 登録の新しい順(created_at、同じ場合は id の降順)に返します。
- **ページ分けはしません。** 条件に合うレシピを、すべて返します。
- 当たらない場合や、存在しないカテゴリを指定した場合は、空の配列を返します。

```json
[
  {
    "id": 1,
    "name": "肉じゃが",
    "category": {"id": 1, "name": "主菜"},
    "cook_minutes": 30,
    "is_favorite": true
  }
]
```

**検索の規則**
1. `q` を空白(全角・半角)で区切り、言葉に分けます。言葉がなければ、検索の条件なしとします。
2. 言葉ごとに、レシピ名か、いずれかの材料名に部分一致するかを調べます。
3. すべての言葉が当たるレシピを返します。`category_id`、`favorite` とは、すべての条件を満たすもの(AND)にします。
4. `%`、`_`、`\` はエスケープし、ただの文字として検索します。
5. 文字の違いの扱いは、[DB 設計](database.md)の4章のとおりです。

### 3.4 GET /api/recipes/{id}
```json
{
  "id": 1,
  "name": "肉じゃが",
  "category": {"id": 1, "name": "主菜"},
  "description": null,
  "cook_minutes": 30,
  "servings": 2,
  "is_favorite": true,
  "ingredients": [
    {"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450},
    {"name": "塩", "quantity": null, "unit": "少々", "grams": null}
  ],
  "steps": [{"body": "材料を切る"}, {"body": "炒める"}],
  "created_at": "2026-12-11T01:23:45Z",
  "updated_at": "2026-12-11T01:23:45Z"
}
```
`ingredients` と `steps` は、登録した順に並びます。

### 3.5 POST /api/recipes
```json
{
  "name": "肉じゃが",
  "category_id": 1,
  "description": null,
  "cook_minutes": 30,
  "servings": 2,
  "ingredients": [{"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450}],
  "steps": [{"body": "材料を切る"}]
}
```
- 配列の順番が、そのまま表示の順番(position)になります。
- `is_favorite` は受け付けません(登録時は `false`)。
- 応答は、3.4 と同じ形です。

### 3.6 PUT /api/recipes/{id}
送る形は 3.5 と同じで、すべての項目を送ります。

- **材料と手順は、全部を入れ替える方式です。** 登録済みの行を削除して、送られた行を登録し直します。1行ごとの番号(id)は、送受信しません。
- 入れ替えは1つのトランザクション(まとめて成功か、まとめて取り消し)で行います。
- `is_favorite` と `created_at` は変わりません。
- 応答は、3.4 と同じ形です。

### 3.7 DELETE /api/recipes/{id}
レシピと、その材料・手順を削除します。応答の本文はありません。

### 3.8 PATCH /api/recipes/{id}/favorite
```json
{"is_favorite": true}
```
応答は `{"id": 1, "is_favorite": true}` です。切り替えでは `updated_at` を変えません。

## 4. エラー

| 状態 | 場面 | 応答の例 |
|---|---|---|
| 404 | 指定した番号のレシピがない。`{id}` が正の整数でない | `{"message": "レシピが見つかりません"}` |
| 422 | 入力の誤り | 下の形 |
| 500 | サーバー側の想定外のエラー | `{"message": "サーバーでエラーが発生しました"}` |
| 503 | `/api/health` で DB に接続できない | `{"status": "unavailable"}` |

```json
{
  "errors": [
    {"field": "name", "message": "レシピ名を入力してください"},
    {"field": "ingredients.0.quantity", "message": "数量は空にしてください"}
  ]
}
```

- `{id}` が正の整数でない場合(`0`、`-1`、`abc`、`1.5` など)は、422 ではなく、404 を返します。`{id}` を使うすべての API で同じです。
- `field` は、画面が該当する欄の近くに理由を表示するために使います。番号は0から数えます。
- FastAPI の標準の形(英語)は使わず、この形にそろえます。
- エラーの内部情報(例外の文章、接続先)は、応答に含めません。詳しい内容はサーバーのログに残します。
