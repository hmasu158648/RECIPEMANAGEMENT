# 開発の手引き

| 項目 | 内容 |
|---|---|
| 版 | 0.1 |
| 更新日 | 2026-12-24 |
| 状態 | 確認済み |
| 上位文書 | [README](../README.md) |

README の「手元で動かす」が終わった人向けの、詳しい説明です。起動し直し、テスト、画像の撮り直しの方法をまとめています。特に書いていないコマンドは、リポジトリの直下で実行します。

## 1. アドレスとポート
ほかのアプリと重ならないように、次のポートを使います。

| 用途 | 開発用 | 画面の自動テスト用 |
|---|---|---|
| 画面 | http://localhost:3100 | 3101 |
| API | http://127.0.0.1:8100 | 8101 |
| MySQL | 127.0.0.1:3307(DB は `recipe`) | 同じ MySQL の、別の DB(`recipe_test`) |

| 見たいもの | アドレス |
|---|---|
| API の仕様書(自動生成) | http://127.0.0.1:8100/docs |
| API が動いているか | http://127.0.0.1:8100/api/health(`{"status":"ok"}` なら正常。MySQL につながらないときは、503 と `{"status":"unavailable"}`) |

開発中は、画面の `/api` への通信を、API(8100)へ中継します。

## 2. 起動し直す・止める

```bash
node scripts/dev-restart.mjs           # MySQL・API・画面を、すべて起動し直す
node scripts/dev-restart.mjs api       # API(8100)だけ
node scripts/dev-restart.mjs web       # 画面(3100)だけ
node scripts/dev-restart.mjs db        # MySQL(3307)だけ
node scripts/dev-restart.mjs stop      # すべて止める(MySQL のデータは残る)
```

- 止める相手は、このアプリの API(uvicorn)と画面(next)だけです。別のアプリがポートを使っているときは、止めずに知らせます。
- うまく起動しないときは、`.dev-logs/` の記録を見ます(Git には入りません)。
- `npm run build` のあとに画面の表示がおかしいときは、`web` で起動し直します。

### 1つずつ起動する
ログをその場で見たいときは、別々のターミナルで起動します。止めるときは `Ctrl+C` です。

```bash
# MySQL
docker compose up -d --wait db

# API
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8100

# 画面
cd frontend
npm run dev
```

MySQL だけを止めるときは、`docker compose stop db` です。

## 3. DB
テーブルの作成と、カテゴリ6件の登録は、Alembic の移行(テーブルの変更を、順番に記録して適用するしくみ)で行います。移行を追加したときは、もう一度実行します。

```bash
cd backend
.venv/Scripts/python.exe -m alembic upgrade head
```

見本のレシピの内容は、[backend/samples/recipes.json](../backend/samples/recipes.json) です。レシピが1件でもあるときは、重複を防ぐため、登録せずに止まります。

## 4. テスト
### 4.1 準備(初回だけ)
テスト用の DB(`recipe_test`)を作ります。Git Bash で実行します。パスワードは、コンテナの設定から読むので、入力は要りません。

```bash
docker compose exec db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "CREATE DATABASE IF NOT EXISTS recipe_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci; GRANT ALL ON recipe_test.* TO \"recipe_app\"@\"%\";"'
```

画面のテスト用の Chrome を入れます。

```bash
cd frontend
npx playwright install chromium
```

どのテストも、先に MySQL を起動しておきます。ふだんのデータ(`recipe`)には触れません。**API のテストと画面のテストは、同じ DB を使うので、同時に実行しないでください。**

### 4.2 API

```bash
cd backend
.venv/Scripts/python.exe -m pytest                  # テスト
.venv/Scripts/python.exe -m ruff check .            # 書き方の検査
.venv/Scripts/python.exe -m ruff format --check .   # 整形のずれの検査(直すときは --check を外す)
.venv/Scripts/python.exe -m mypy                    # 型の検査
```

### 4.3 画面

```bash
cd frontend
npm run e2e      # 画面の自動テスト(Chrome を自動で動かす。3分ほど)
npm run lint     # 書き方の検査
npm run build    # 本番用のビルド(型の検査を含む)
```

`npm run e2e` は、テスト専用の API と画面を自動で起動し、終わると止めます。テストの中身は、[frontend/e2e/](../frontend/e2e/) にあります。

## 5. README の画像を撮り直す
画面を変えたときに実行します。Chrome を自動で操作して撮るので、アドレスバーは写りません。

```bash
cd frontend
npm run screenshots   # 画面の画像
npm run demo          # 操作の動く画像(docs/images/demo.gif)
```

操作の流れは、[frontend/e2e/demo.spec.ts](../frontend/e2e/demo.spec.ts) に書いています。AWS で動かした画面の画像(`aws-list.png`、`aws-detail.png`)は、このコマンドでは変わりません。

## 6. 漢字の読みの辞書
`npm run dev` と `npm run build` の前に、辞書(約17.8MB)を `frontend/public/dict/` へ自動でコピーします(Git には入れません)。辞書の著作権表示 [kuromoji-NOTICE.md](../frontend/licenses/kuromoji-NOTICE.md) がないと、`npm run build` は止まります。
