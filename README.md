# レシピ管理アプリ

自分のレシピを登録して、材料で探せるアプリです。RaiseTech AIエンジニア育成コース 初級編の最終課題として作っています。

> **現在の状況(暫定版):** フェーズ4(バックエンド API)まで完了しています。API は、テスト122件が通っています。画面(フェーズ5)は、これから作ります。この README は、フェーズが進むたびに更新します。

## できること(予定)

- レシピ(名前、カテゴリ、材料、手順)の登録・編集・削除
- 材料の名前での検索と、お気に入りでの絞り込み

詳しくは [機能要件](docs/requirements/functional.md) と [画面仕様](docs/requirements/screens.md) を見てください。

## 構成

| 層 | 技術 |
|---|---|
| 画面 | Next.js(静的エクスポート)+ TypeScript + Tailwind CSS |
| API | Python 3.13 + FastAPI + SQLAlchemy + Alembic |
| DB | MySQL 8.4 |
| 本番 | AWS(EC2 と RDS のみ)。Terraform で作成 |

選んだ理由と版は [技術選定](docs/requirements/tech-stack.md)、AWS の構成は [インフラ構成](docs/deploy/infrastructure.md) にあります。

## 手元で動かす

### 必要なもの

- Docker Desktop
- Python 3.13(Windows の `py` ランチャー)
- Node.js(動作確認は v26)

### ポート

他のアプリと重ならないように、次のポートを使います。

| 用途 | アドレス |
|---|---|
| 画面 | http://localhost:3100 |
| API | http://127.0.0.1:8100 |
| MySQL | 127.0.0.1:3307 |

### 1. 設定ファイル(`.env`)を作る

[.env.example](.env.example) を参考に、同じ場所に `.env` を作り、`MYSQL_ROOT_PASSWORD` と `MYSQL_PASSWORD` に、推測されにくい値を入れます。`.env` は Git に入りません。値を、コードや文書に書かないでください。

### 2. MySQL を起動する

```bash
docker compose up -d db
docker compose ps
```

`STATUS` が `healthy` になれば、準備ができています。

### 3. テーブルを作る(初回と、移行を追加したとき)

テーブルの作成と、カテゴリ6件の登録は、Alembic の移行で行います。初回は、次の手順の「初回だけ」の2行(仮想環境とライブラリの準備)を、先に実行してください。

```bash
cd backend
.venv/Scripts/python.exe -m alembic upgrade head
```

テスト用の DB(`recipe_test`)は、初回に1度だけ作ります。手元の開発データには触れません。パスワードは、コンテナの設定から読むため、入力は要りません。

```bash
docker compose exec db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "CREATE DATABASE IF NOT EXISTS recipe_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci; GRANT ALL ON recipe_test.* TO \"recipe_app\"@\"%\";"'
```

### 4. API を起動する(初回は準備が必要)

初回だけ、仮想環境を作って、ライブラリを入れます。

```bash
py -3.13 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
```

起動します。

```bash
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8100
```

動作確認: http://127.0.0.1:8100/api/health を開いて、`{"status":"ok"}` と出れば成功です。API の仕様書(自動生成)は、http://127.0.0.1:8100/docs で見られます。MySQL に接続できないときは、503 と `{"status":"unavailable"}` を返します。

### 5. 画面を起動する(初回は準備が必要)

初回だけ、ライブラリを入れます。

```bash
cd frontend
npm ci
```

起動します。

```bash
npm run dev
```

http://localhost:3100 を開いて、「サーバーに接続できました」と出れば成功です。開発中は、画面の `/api` への通信を、API(8100)へ中継します。

### 6. 止める

画面、API は、起動したターミナルで `Ctrl+C` を押します。MySQL は次のとおりです(データは残ります)。

```bash
docker compose stop db
```

### テストと確認

```bash
# API のテスト(MySQL を起動し、テスト用の DB を作っておく。毎回、空の状態から作り直す)
cd backend
.venv/Scripts/python.exe -m pytest

# 画面の文法チェックと、本番用のビルド
cd frontend
npm run lint
npm run build
```

## 文書

| 文書 | 内容 |
|---|---|
| [要件定義書](docs/requirements/requirements.md) | 目的、範囲、制約 |
| [機能要件](docs/requirements/functional.md) | できること(F-01〜F-12) |
| [画面仕様](docs/requirements/screens.md) | 画面と操作 |
| [非機能要件](docs/requirements/non-functional.md) | 性能、安全性、対応ブラウザ |
| [技術選定](docs/requirements/tech-stack.md) | 技術と版、選んだ理由 |
| [DB 設計](docs/design/database.md) | テーブルと制限 |
| [API 設計](docs/design/api.md) | エンドポイントと応答 |
| [API の受け入れ条件とテストの対応](docs/design/api-acceptance.md) | 受け入れ条件が、どのテストで確認できているか |
| [インフラ構成](docs/deploy/infrastructure.md) | AWS の構成と安全のルール |

## AWS へのデプロイ

フェーズ6〜7で書きます。

## 画面のスクリーンショット

機能ができたあとに追加します。
