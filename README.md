# レシピ管理アプリ

自分のレシピを登録して、材料で探せるアプリです。RaiseTech AIエンジニア育成コース 初級編の最終課題として作っています。

> **現在の状況:** 手元と AWS(EC2 と RDS)の両方で動くことを確認しています。API のテスト134件と、画面の自動テスト54件が通っています。AWS の環境は、費用を抑えるため、使うときだけ作ります(ふだんは削除しています)。

![レシピを検索し、登録して、削除するまでの操作の様子](docs/images/demo.gif)

手元の環境で、Chrome を自動で操作して録画したものです。AWS で動かした画面は、[画面のスクリーンショット](#画面のスクリーンショット)にあります。

## できること

- レシピ(名前、カテゴリ、材料、手順)の登録・編集・削除
- 一覧の、カテゴリでの絞り込み、お気に入りでの絞り込み、並び替え
- レシピ名・材料名での検索。入力すると候補が出ます(漢字の名前も、ひらがなで探せます)
- お気に入り(しおり)の切り替え
- レシピの複製と、全レシピの書き出し
- 材料・手順の行の追加・削除・並べ替え。入力途中で画面を離れるときは、確認が出ます

画面は、ふわっと現れるなどの動きがあります(OS の「動きを減らす」設定のときは、動きません)。マウスを使わず、キーボードだけでも操作できます。対応するブラウザは、PC の Google Chrome です。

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

http://localhost:3100 を開いて、レシピの一覧が出れば成功です(レシピが0件のときは、「レシピがまだありません」と出ます)。開発中は、画面の `/api` への通信を、API(8100)へ中継します。

`npm run dev` と `npm run build` の前に、漢字の読みを調べる辞書(約17.8MB)を `frontend/public/dict/` へ、自動でコピーします(Git には入れません)。辞書の著作権表示 `frontend/licenses/kuromoji-NOTICE.md` がないと、`npm run build` は止まります。「使っている部品」の節を参照してください。

### 6. 見本のレシピを入れる(任意)

すぐに試せるように、見本のレシピ11件を用意しています。API を起動した状態で、別のターミナルから実行します。

```bash
cd backend
.venv/Scripts/python.exe scripts/load_samples.py
```

- 「見本のレシピを 11件 登録しました」と出れば成功です。一覧の画面を再読み込みすると、表示されます。
- レシピが1件でもあるときは、重複を防ぐため、何もせずに止まります。
- 見本の内容は、[backend/samples/recipes.json](backend/samples/recipes.json) です。

### 7. 止める

画面、API は、起動したターミナルで `Ctrl+C` を押します。MySQL は次のとおりです(データは残ります)。

```bash
docker compose stop db
```

### 起動し直す・止める(まとめて自動で)

前回の画面や API が残っていて、ポートが使用中のときは、次のコマンドで、止めて起動し直せます。リポジトリ直下で実行します(Windows 用です)。

```bash
node scripts/dev-restart.mjs           # MySQL・API・画面を、すべて起動し直す
node scripts/dev-restart.mjs api       # API(8100)だけ
node scripts/dev-restart.mjs web       # 画面(3100)だけ
node scripts/dev-restart.mjs db        # MySQL(3307)だけ
node scripts/dev-restart.mjs stop      # すべて止める(MySQL のデータは残ります)
```

止める相手は、このアプリの API(uvicorn)と画面(next)だけです。別のアプリがポートを使っているときは、止めずに知らせます。ログは `.dev-logs/` に出ます(Git には入りません)。

### テストと確認

```bash
# API のテスト(MySQL を起動し、テスト用の DB を作っておく。毎回、空の状態から作り直す)
cd backend
.venv/Scripts/python.exe -m pytest

# API のコードの検査(設定は backend/pyproject.toml)
.venv/Scripts/python.exe -m ruff check .         # 書き方の検査
.venv/Scripts/python.exe -m ruff format --check . # 整形のずれの検査(直すときは --check を外す)
.venv/Scripts/python.exe -m mypy                 # 型の検査

# 画面の文法チェックと、本番用のビルド
cd frontend
npm run lint
npm run build
```

画面の自動テスト(Playwright)は、Chrome を自動で動かして、画面の動きを確かめます(54件)。確かめる内容は、機能要件の受け入れ条件(F-01〜F-11)、入力候補、入力途中で「戻る」を押したときの確認、画面の動き(「動きを減らす」設定のときも含む)、キーボードだけでの操作と読み上げ用の名前です。初回だけ、テスト用の Chrome を入れます。

```bash
cd frontend
npx playwright install chromium
npm run e2e
```

`npm run e2e` は、テスト専用の API(8101)、画面(3101)、DB(`recipe_test`)を自動で起動します。MySQL は、先に起動しておいてください。いつもの開発用のデータ(`recipe`)には、触れません。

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
| [インフラ構成](docs/deploy/infrastructure.md) | AWS の構成と安全のルール、確認の結果 |

## 使っている部品

外部の部品は、ライセンスを確認してから使っています。一覧と確認の経緯は、[非機能要件の6章](docs/requirements/non-functional.md)にあります。

| 部品 | 使う場所 | ライセンス |
|---|---|---|
| kuromoji(`@patdx/kuromoji`) | 検索の入力候補で、漢字の読みを調べる | Apache-2.0 |
| kuromoji の辞書(mecab-ipadic-2.7.0-20070801) | 同上。自分のサーバーから配る | 下の「辞書の著作権表示」のとおり |
| shadcn/ui の部品(`@base-ui/react`、`cn`、`tw-animate-css`) | 画面の部品(ボタン、入力欄、選択など) | MIT |
| `class-variance-authority` | 部品の見た目の切り替え | Apache-2.0 |
| Lucide(`lucide-react`。しおり、行のボタンなどのアイコン) | アイコン | ISC |
| Playwright(`@playwright/test`。開発のときだけ使う) | 画面の自動テストと、操作の様子の録画 | Apache-2.0 |
| sharp(Next.js と一緒に入る。開発のときだけ使う) | 録画を、動く画像(GIF)にする | Apache-2.0 |
| GSAP(`gsap`、`@gsap/react`) | 画面の動き(画面の切り替え、通知、ダイアログ、一覧、行の追加・削除)。「動きを減らす」設定のときは動かさない | GSAP の標準の無料ライセンス |

### 辞書の著作権表示

kuromoji の辞書は、mecab-ipadic-2.7.0-20070801 です。

> Copyright 2000, 2001, 2002, 2003 Nara Institute of Science and Technology. All Rights Reserved.

使用、複製、再配布は許可されています。条件は、どの複製にも、上の著作権表示と、無保証(NO WARRANTY)の条項を含めることです。**全文は、辞書と一緒に配っています**(画面と同じサーバーの `/dict/NOTICE.md`。もとのファイルは [`frontend/licenses/kuromoji-NOTICE.md`](frontend/licenses/kuromoji-NOTICE.md)、公式のリポジトリの [`NOTICE.md`](https://github.com/patdx/kuromoji.js/blob/main/NOTICE.md) の全文)。kuromoji 本体の Apache-2.0 のライセンス文も、`/dict/LICENSE-2.0.txt` として一緒に配っています。

## AWS へのデプロイ

EC2 1台(画面と API)と、RDS(DB)で動かします。作成、アプリの配置、削除は、[scripts/aws.mjs](scripts/aws.mjs) が自動で行います(Windows 用です)。

```mermaid
flowchart LR
    U[自分の PC] -->|HTTP| N
    subgraph EC2
        N[nginx<br>画面を配信] -->|/api| A[FastAPI]
    end
    A -->|暗号化して接続| R[(RDS<br>MySQL 8.4)]
```

> **料金がかかります。** 作成した時点から、削除するまで続きます。先に、AWS の請求の画面で、クレジットの残高と予算アラートを確認してください。

### 1. 準備(初回だけ)

「手元で動かす」の準備(Node.js と、`frontend` での `npm ci`)に加えて、次のものが必要です。

- Terraform 1.17
- AWS の認証情報(AWS CLI でログインするなど、Terraform から AWS を操作できる状態)
- このアプリ専用の SSH 鍵: `ssh-keygen -t ed25519 -f ~/.ssh/recipeapp` で作ります。
- 設定ファイル: [infra/terraform.tfvars.example](infra/terraform.tfvars.example) を参考に、同じ場所に `terraform.tfvars` を作り、`my_ip` に自分のグローバル IP を書きます。**接続できるのは、この IP からだけです。** Git には入りません。

最後に、Terraform の部品を取得します。

```bash
terraform -chdir=infra init
```

### 2. 作る

```bash
node scripts/aws.mjs up
```

画面のビルド、EC2 と RDS の作成、アプリの配置、レシピの登録まで、自動で進みます(10分から15分ほど)。終わると、ブラウザでアプリが開きます。

- 初回は、見本のレシピ11件が入ります。2回目からは、前に削除したときのレシピが戻ります。
- DB のパスワードは自動で作られるので、決めたり、入力したりする必要はありません。
- コードを変えたあとに、もう一度実行すると、レシピを残したまま、アプリだけが新しくなります。
- アドレスバーに EC2 の IP が出るので、画面の画像を公開するときは注意してください。

### 3. 状態を調べる

```bash
node scripts/aws.mjs status
```

### 4. 消す

```bash
node scripts/aws.mjs down
```

全レシピの控えを、PC の `backups/` に保存してから、AWS に作ったものをすべて消します。控えを取れなかったときは、消さずに止まります。

- `terraform destroy` は、直接使わないでください。控えを取らずに消えます。
- 控えは PC の中だけにあります(Git には入りません)。

しくみと、安全のための決まりは、[インフラ構成](docs/deploy/infrastructure.md)にあります。

## 画面のスクリーンショット

見本のレシピは、すべて架空のものです。

### AWS で動かした画面

EC2 と RDS で動かして撮りました(2026-12-24)。

![AWS で動かしたレシピの一覧](docs/images/aws-list.png)

![AWS で動かしたレシピの詳細](docs/images/aws-detail.png)

### 手元で動かした画面

#### レシピの一覧
![レシピの一覧](docs/images/list.png)

#### 検索の入力候補
![検索の入力候補](docs/images/suggest.png)

#### レシピの詳細
![レシピの詳細](docs/images/detail.png)

#### レシピの登録(入力済み)
![レシピの登録](docs/images/form.png)

#### 入力の誤りの表示
![入力の誤りの表示](docs/images/form-error.png)

手元の画面の画像は、次のコマンドで撮り直せます(テスト用の DB に見本のデータを入れて、Chrome で撮ります。画面の中身だけを撮るので、アドレスバーは写りません)。

```bash
cd frontend
npm run screenshots
```

### 操作の様子(動く画像)

この README の最初にある動く画像も、次のコマンドで撮り直せます。Chrome を自動で操作して録画し、`docs/images/demo.gif` に保存します。操作の流れは、[frontend/e2e/demo.spec.ts](frontend/e2e/demo.spec.ts) に書いています。

```bash
cd frontend
npm run demo
```

どちらも、MySQL を先に起動しておいてください。ふだんのデータには触れません。
