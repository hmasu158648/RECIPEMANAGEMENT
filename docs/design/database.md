# DB 設計

| 項目 | 内容 |
|---|---|
| 版 | 0.3 |
| 更新日 | 2026-12-17 |
| 状態 | 確認済み |
| 上位文書 | [要件定義書](../requirements/requirements.md) |

DB は MySQL 8.4 です。**文字数と件数の上限は、この文書を正とします。**

## 1. ER 図
ER 図は、テーブルと、その関係を表す図です。

```mermaid
erDiagram
    categories ||--o{ recipes : "分類する"
    recipes ||--|{ ingredients : "持つ"
    recipes ||--|{ steps : "持つ"

    categories {
        tinyint id PK
        varchar name UK
        tinyint sort_order
    }
    recipes {
        bigint id PK
        varchar name
        tinyint category_id FK
        varchar description
        smallint cook_minutes
        smallint servings
        boolean is_favorite
        datetime created_at
        datetime updated_at
    }
    ingredients {
        bigint id PK
        bigint recipe_id FK
        smallint position
        varchar name
        decimal quantity
        varchar unit
        decimal grams
    }
    steps {
        bigint id PK
        bigint recipe_id FK
        smallint position
        varchar body
    }
```

PK は主キー(行を区別する列)、FK は外部キー(他のテーブルを指す列)、UK は一意(重複できない)です。

## 2. テーブル定義
「必須」が空の列は、値なし(NULL)を許します。

### 2.1 categories(カテゴリ)
| 列 | 型 | 必須 | 内容 |
|---|---|---|---|
| id | TINYINT UNSIGNED | ○ | 主キー |
| name | VARCHAR(20) | ○ | カテゴリ名(一意) |
| sort_order | TINYINT UNSIGNED | ○ | 表示順 |

初期データは次の6件です。Alembic(DB の変更履歴を管理するツール)の移行で登録します。

| id / sort_order | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| name | 主菜 | 副菜 | 汁物 | 主食 | デザート | その他 |

### 2.2 recipes(レシピ)
| 列 | 型 | 必須 | 内容 |
|---|---|---|---|
| id | BIGINT UNSIGNED | ○ | 主キー(自動採番) |
| name | VARCHAR(100) | ○ | レシピ名(同じ名前を許す) |
| category_id | TINYINT UNSIGNED | ○ | categories.id |
| description | VARCHAR(1000) | | 説明 |
| cook_minutes | SMALLINT UNSIGNED | | 調理時間(分) |
| servings | SMALLINT UNSIGNED | | 人数 |
| is_favorite | BOOLEAN | ○ | お気に入り(初期値は false) |
| created_at | DATETIME(6) | ○ | 登録日時(UTC) |
| updated_at | DATETIME(6) | ○ | 更新日時(UTC) |

`updated_at` には、MySQL の自動更新(`ON UPDATE CURRENT_TIMESTAMP`)を**付けません**。自動更新を付けると、お気に入りの切り替え(`is_favorite` の変更)でも更新日が変わってしまうためです。API が、編集(PUT)のときだけ、明示的に現在の日時を設定します。

一覧は、初期状態では created_at の新しい順(同じ場合は id の大きい順)に並べます。利用者が選べる並び順(古い順、名前順、調理時間が短い順)でも、同じ値のときは、この新しい順にそろえます。名前順は name の照合順序(4章と同じ)、調理時間が短い順は cook_minutes の昇順(NULL は最後)です。並べ替えのための索引は、件数が少ないため、設けません。

同じ名前のレシピは登録できます。区別するための表示は、画面に設けません。

### 2.3 ingredients(材料)
| 列 | 型 | 必須 | 内容 |
|---|---|---|---|
| id | BIGINT UNSIGNED | ○ | 主キー |
| recipe_id | BIGINT UNSIGNED | ○ | recipes.id |
| position | SMALLINT UNSIGNED | ○ | 並び順(1から) |
| name | VARCHAR(100) | ○ | 材料名 |
| quantity | DECIMAL(7,2) | | 数量(例: 2、0.5) |
| unit | VARCHAR(10) | | 単位 |
| grams | DECIMAL(7,1) | | 目安のグラム数(手入力。自動換算はしない) |

単位は、次の中から選びます。テーブルは作らず、API で検査します。

`g`、`kg`、`ml`、`L`、`小さじ`、`大さじ`、`カップ`、`杯`、`個`、`本`、`枚`、`かけ`、`ブロック`、`箱`、`袋`、`パック`、`缶`、`丁`、`束`、`少々`、`適量`

最も長い単位は、`ブロック`と`パック`の4文字です。`unit` 列は VARCHAR(10) のため、列の変更は要りません。

### 2.4 steps(手順)
| 列 | 型 | 必須 | 内容 |
|---|---|---|---|
| id | BIGINT UNSIGNED | ○ | 主キー |
| recipe_id | BIGINT UNSIGNED | ○ | recipes.id |
| position | SMALLINT UNSIGNED | ○ | 並び順(1から) |
| body | VARCHAR(500) | ○ | 手順の文章 |

### 2.5 共通のルール
- ingredients と steps は、(recipe_id, position) を一意にします。
- レシピを削除すると、その材料と手順も削除します(ON DELETE CASCADE)。
- レシピで使っているカテゴリは、削除できません。

## 3. 入力チェック
API で検査します。画面でも同じ内容を確認します。文字数は、前後の空白を除いて数えます。

| 項目 | 条件 |
|---|---|
| レシピ名 | 必須。1〜100文字 |
| カテゴリ | 必須。登録済みのもの |
| 説明 | 1000文字まで |
| 調理時間 | 1〜1440の整数(分) |
| 人数 | 1〜100の整数 |
| 材料の件数 | 1〜50件 |
| 材料名 | 必須。1〜100文字 |
| 数量 | 0より大きく、99999.99以下。小数は2桁まで |
| 単位 | 2.3 の候補のいずれか |
| グラム数 | 0より大きく、999999.9以下。小数は1桁まで |
| 手順の件数 | 1〜50件 |
| 手順の文章 | 必須。1〜500文字 |

### 数量と単位の組み合わせ

| 数量 | 単位 | 結果 |
|---|---|---|
| 空 | 空 | 可(材料名だけ) |
| 空 | 少々・適量 | 可 |
| 入力 | 少々・適量 | 不可(数量は空にする) |
| 入力 | その他の単位 | 可 |
| 入力 | 空 | 不可(単位を選ぶ) |
| 空 | その他の単位 | 不可(数量を入れる) |

グラム数は、この組み合わせに関係なく、任意で入力できます。

## 4. 文字の扱い(照合順序)
照合順序(文字の比べ方の規則)は、4テーブルすべて **`utf8mb4_0900_as_ci`** にします。MySQL の標準(`utf8mb4_0900_ai_ci`)は濁点の違いを無視するため、使いません。移行(Alembic)でテーブルに指定します。

### 検索(LIKE)での動き
2026-12-11 に、MySQL 8.4.13 で `SELECT` を使って確認しました。

| 比べた文字 | 結果 |
|---|---|
| 卵 と たまご | 一致しない |
| たまご と タマゴ | 一致する |
| Egg と egg | 一致する |
| 全角の英字 と 半角の英字 | 一致する |
| タマネ と 半角カナの ﾀﾏﾈ | 一致する |
| タマゴ と 半角カナの ﾀﾏｺﾞ(濁点つき) | **一致しない** |
| じゃが と じやが(小書き文字) | 一致する |
| かぼちゃ と かほちゃ(濁点) | 一致しない |
| エスケープ: `'100%' LIKE '%0\%%'` | 一致する |

エスケープの行は、`\%` を使った条件が `100%` に一致することの確認です。`_` と `\` の扱いは、**フェーズ4の pytest で確認しました**(2026-12-17)。API が `%`、`_`、`\` をエスケープするため、どれも、ただの文字として検索できます(`%` で「100%の果汁」だけ、`_` で「A_B」だけ、`\` で「a\b」だけが当たり、「AxB」や「100円のパン」には当たらない)。

半角カナの濁点つきは、`=` の比較では一致しますが、`LIKE` では一致しません。そのため、**`=` ではなく `LIKE` の結果を正とします。** この表は、フェーズ4で pytest のテストにしました(`backend/tests/test_recipes_list.py`。12通りとも、表のとおりでした)。

## 5. 検索の考え方
- 言葉ごとに、「レシピ名に含まれる」または「いずれかの材料名に含まれる」を調べ、すべての言葉が当たるレシピを返します。
- 検索語の `%`、`_`、`\` は API でエスケープし(特別な意味を打ち消し)、ただの文字として検索します。
- 小さな規模(100件程度)のため、検索用の索引は追加しません。
