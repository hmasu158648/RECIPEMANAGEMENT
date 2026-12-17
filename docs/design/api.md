# API 設計

| 項目 | 内容 |
|---|---|
| 版 | 0.5 |
| 更新日 | 2026-12-17 |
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
| `GET /api/recipes/export` | 全レシピの書き出し(入力候補の元データにも使う) | 200 | F-09、F-12 |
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
| `sort` | 並び順(任意)。`newest`(新しい順)、`oldest`(古い順)、`name`(名前順)、`cook_minutes`(調理時間が短い順)。省略は `newest`。ほかの値は、422(4章) |

- 並び順は、`sort` で決めます。**どの並び順でも、同じ値のときは、新しい順(created_at の降順、同じ場合は id の降順)にそろえます。**
  - `oldest`: created_at の昇順、同じ場合は id の昇順。
  - `name`: レシピ名の昇順(DB の照合順序による。[DB 設計](database.md)の4章)。
  - `cook_minutes`: 昇順。`null`(未入力)は最後。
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

### 3.3.1 GET /api/recipes/export
全レシピを、1つの配列で返します(F-09)。パラメータはありません(検索や絞り込みには影響されません)。

- 登録の古い順に返します(読み込みで戻したときに、元の順番になるため)。
- 各レシピは、3.4 から `id`、`created_at`、`updated_at` を除いた形です。カテゴリは、番号ではなく**名前**(`"category": "主菜"`)で書きます。
- 応答には `Content-Disposition: attachment` を付けず、ファイルにする処理(ファイル名 `recipes-年月日.json`)は、画面側で行います。
- `/api/recipes/{id}` と形が重なるため、実装では `export` の定義を、`{id}` より先に置きます。
- **検索の入力候補(F-12)にも使います。** 候補は、全レシピのレシピ名と材料名から作りますが、一覧の API(3.3)の応答には材料名がありません。そのため、画面が、一覧の画面を開いたときと、レシピを登録・編集・削除したあとに、この API を呼んで、候補の元データにします。候補用の API は、別に設けません。想定は100件程度のため、応答の大きさは数百KB 以下です(件数が大きく増えた場合は、候補専用の API を検討します)。

```json
[
  {
    "name": "肉じゃが",
    "category": "主菜",
    "description": null,
    "cook_minutes": 30,
    "servings": 2,
    "is_favorite": true,
    "ingredients": [{"name": "じゃがいも", "quantity": 3, "unit": "個", "grams": 450}],
    "steps": [{"body": "材料を切る"}]
  }
]
```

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

## 5. 処理の流れ
「登録」と「検索」で、データがどの順に流れるかを示します。画面と API の間は、AWS 上では nginx(画面のファイルを配信し、`/api` を API へ中継する)が受け持ちます。手元の開発では、Next.js の開発サーバーが中継します。どちらも、画面から見ると、同じ `/api` への呼び出しです。

### 5.1 登録(UC-01)

```mermaid
sequenceDiagram
    actor U as 利用者
    participant B as ブラウザ(画面)
    participant N as 中継(nginx / 開発サーバー)
    participant A as API(FastAPI)
    participant D as DB(MySQL)

    U->>B: 入力して [保存]
    B->>B: [保存] を押せなくする(二重登録の防止)
    B->>N: POST /api/recipes
    N->>A: POST /api/recipes
    A->>A: 入力を検査する(3.5、DB 設計の3章)
    alt 入力に誤りがある
        A-->>B: 422 と errors(欄ごとの理由)
        B-->>U: 該当の欄の近くに理由を表示(入力は残す)
    else 入力が正しい
        A->>D: トランザクション開始
        A->>D: レシピ、材料、手順を登録
        D-->>A: 登録できた(id)
        A->>D: コミット
        A-->>B: 201 とレシピの内容
        B-->>U: 詳細画面(S-02)を表示
    end
    Note over B,A: 10秒以内に応答がない場合は、「保存できませんでした」と表示し、入力を残す
```

- 材料・手順のどれか1行でも登録に失敗した場合は、ロールバック(取り消し)して、レシピも登録されません(3.6 と同じ方針)。

### 5.2 検索(UC-02)

```mermaid
sequenceDiagram
    actor U as 利用者
    participant B as ブラウザ(画面)
    participant N as 中継(nginx / 開発サーバー)
    participant A as API(FastAPI)
    participant D as DB(MySQL)

    U->>B: 言葉を入力して Enter(またはカテゴリ、お気に入りのみを変更)
    B->>N: GET /api/recipes?q=鶏肉 玉ねぎ&category_id=1&favorite=true
    N->>A: GET /api/recipes?...
    A->>A: q を空白で言葉に分ける(3.3 の検索の規則)
    A->>A: %、_、\ をエスケープする
    A->>D: 言葉ごとに「レシピ名 または いずれかの材料名」に部分一致、かつ カテゴリ、お気に入り
    D-->>A: 当たったレシピ(新しい順)
    A-->>B: 200 とレシピの配列(0件なら空の配列)
    alt 1件以上ある
        B-->>U: 一覧を表示
    else 0件
        B-->>U: 「条件に合うレシピはありません」
    end
```

- 言葉が複数のときは、言葉ごとの条件をすべて満たす(AND)レシピだけが返ります。
- カテゴリや「お気に入りのみ」を変えるときは、実行済みの検索の言葉(`q`)を付けたまま送ります(画面仕様の3章)。
