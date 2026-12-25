# レシピ管理アプリ

自分のレシピを登録して、材料で探せる Web アプリです。「冷蔵庫の鶏肉と玉ねぎで、何が作れる?」に、すぐ答えられます。

![検索、絞り込み、登録、編集、複製、削除、書き出しまで、一通りの操作の様子](docs/images/demo.gif)

約1分の動画で、できることを一通り見られます(くり返し再生します)。画面の下の番号は、次の場面を表します。

| 番号 | 場面 |
|---|---|
| 1 | 探す(ひらがなで漢字の名前、カタカナでひらがなの材料、材料を2つ) |
| 2 | カテゴリとお気に入りで絞り込む、並べ替える |
| 3 | 料理中に、終わった材料や手順に印を付ける |
| 4 | 登録する(材料と手順の行の追加、並べ替え、削除) |
| 5 | 編集する、お気に入りにする、複製する |
| 6 | 削除する、全レシピを書き出す |

RaiseTech AIエンジニア育成コース 初級編の最終課題として作りました。手元の PC と AWS の両方で動くことを確認しています。AWS の環境は、費用を抑えるため、使うときだけ作ります(ふだんは削除しています)。

| 知りたいこと | 見る場所 |
|---|---|
| 何ができるか | [主な機能](#主な機能)、[画面](#画面) |
| どう作られているか | [システム構成](#システム構成) |
| 自分の PC で動かしたい | [手元で動かす](#手元で動かす) |
| AWS で動かしたい | [AWS で動かす](#aws-で動かす) |
| 設計を詳しく知りたい | [文書](#文書) |

## 主な機能

| 機能 | 内容 |
|---|---|
| 登録・編集・削除 | レシピの名前、カテゴリ、材料、手順などを管理する |
| 検索 | レシピ名と材料名で探す。「鶏肉 玉ねぎ」のように、複数の言葉も使える |
| 入力候補 | 入力の途中で候補が出る。漢字の名前も、ひらがなで見つかる |
| 絞り込み・並び替え | カテゴリやお気に入りで絞り込み、新しい順や調理時間の順に並べる |
| お気に入り | しおりを押して、印を付ける |
| 複製 | 登録済みのレシピをもとに、新しいレシピを作る |
| 書き出し | 全レシピを、1つのファイル(JSON)に保存する |

対応するブラウザは、PC の Google Chrome です。

## 画面

レシピは、すべて架空の見本です。

| レシピの一覧(AWS で動かした画面) | レシピの詳細(AWS で動かした画面) |
|---|---|
| ![AWS で動かしたレシピの一覧](docs/images/aws-list.png) | ![AWS で動かしたレシピの詳細](docs/images/aws-detail.png) |

| 検索の入力候補 | レシピの登録 |
|---|---|
| ![検索の入力候補](docs/images/suggest.png) | ![レシピの登録](docs/images/form.png) |

<details>
<summary>ほかの画面を見る(入力の誤りの表示、手元で動かした一覧と詳細)</summary>

![入力の誤りの表示](docs/images/form-error.png)

![手元で動かしたレシピの一覧](docs/images/list.png)

![手元で動かしたレシピの詳細](docs/images/detail.png)

</details>

## システム構成

画面、API、DB の3つに分かれています。AWS では、画面と API を1台の EC2(サーバー)に、DB を RDS(データベースのサービス)に置きます。

```mermaid
flowchart LR
    U[ブラウザ] -->|HTTP| N
    subgraph EC2
        N[nginx<br>画面を配信] -->|/api| A[FastAPI<br>API]
    end
    A -->|暗号化して接続| R[(RDS<br>MySQL)]
```

| 部分 | 技術とバージョン |
|---|---|
| 画面 | Next.js 16.5.3、TypeScript 6.0.3、Tailwind CSS 4.3.5 |
| API | Python 3.13、FastAPI 0.167.0、SQLAlchemy 2.1.10 |
| DB | MySQL 8.4 |
| AWS の構築 | Terraform 1.17 |

技術を選んだ理由は、[技術選定](docs/requirements/tech-stack.md)にあります。

## 手元で動かす

Windows 用の手順です。コマンドは、リポジトリの直下で、上から順に実行します。

**必要なもの:** Docker Desktop、Python 3.13、Node.js(v26 で確認)

### 1. 設定ファイルを作る

[.env.example](.env.example) と同じ場所に `.env` というファイルを作り、次の2行を書きます。値は、自分で決めたパスワードです。

```
MYSQL_ROOT_PASSWORD=(推測されにくい値)
MYSQL_PASSWORD=(推測されにくい値)
```

`.env` は Git に入りません。パスワードを、ほかの場所に書かないでください。

### 2. 準備する(初回だけ)

```bash
# API の部品を入れる
py -3.13 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt

# 画面の部品を入れる
cd frontend
npm ci
cd ..

# MySQL を起動して、テーブルを作る
docker compose up -d --wait db
cd backend
.venv/Scripts/python.exe -m alembic upgrade head
cd ..
```

### 3. 起動する

```bash
node scripts/dev-restart.mjs
```

MySQL、API、画面が、まとめて起動します。「完了しました。」と出たら、 http://localhost:3100 を開いてください。

### 4. 見本のレシピを入れる(任意)

```bash
backend/.venv/Scripts/python.exe backend/scripts/load_samples.py
```

11件のレシピが入ります。画面を再読み込みすると、表示されます。

### 5. 止める

```bash
node scripts/dev-restart.mjs stop
```

登録したレシピは残ります。次からは、手順3だけで起動できます。

テストの実行や、1つずつ起動する方法は、[開発の手引き](docs/development.md)にあります。

## AWS で動かす

作成、アプリの配置、削除を、コマンド1つずつで行えます(Windows 用です)。

> **料金がかかります。** 作成してから削除するまで続きます。先に、AWS の請求の画面で、クレジットの残高と予算アラートを確認してください。

### 1. 準備する(初回だけ)

1. 「手元で動かす」の手順2にある、`npm ci` までを済ませます。
2. Terraform 1.17 を入れ、AWS CLI でログインします(Terraform から AWS を操作できる状態にします)。
3. このアプリ専用の SSH 鍵を作ります。

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/recipeapp
   ```

4. [infra/terraform.tfvars.example](infra/terraform.tfvars.example) と同じ場所に `terraform.tfvars` を作り、`my_ip` に自分のグローバル IP を書きます。**アプリに接続できるのは、この IP からだけです。** このファイルは Git に入りません。
5. Terraform の部品を取得します。

   ```bash
   terraform -chdir=infra init
   ```

### 2. 使う

| したいこと | コマンド |
|---|---|
| 作る(コードを変えたあとの更新も同じ) | `node scripts/aws.mjs up` |
| 状態を調べる | `node scripts/aws.mjs status` |
| 消す | `node scripts/aws.mjs down` |

- **作る**: 10分から15分ほどで終わり、ブラウザでアプリが開きます。DB のパスワードは自動で作られるので、入力は要りません。
- **消す**: 先に、全レシピの控えを PC の `backups/` に保存します。次に作ったときに、レシピが元に戻ります。控えを取れなかったときは、消さずに止まります。
- **注意**: `terraform destroy` は直接使わないでください。控えを取らずに消えます。

安全のための決まりと、詳しいしくみは、[インフラ構成](docs/deploy/infrastructure.md)にあります。

## 文書

| 種類 | 文書 |
|---|---|
| 何を作るか | [要件定義書](docs/requirements/requirements.md)、[機能要件](docs/requirements/functional.md)、[画面仕様](docs/requirements/screens.md)、[ユースケース](docs/requirements/usecases.md)、[非機能要件](docs/requirements/non-functional.md) |
| どう作るか | [技術選定](docs/requirements/tech-stack.md)、[DB 設計](docs/design/database.md)、[API 設計](docs/design/api.md)、[インフラ構成](docs/deploy/infrastructure.md) |
| 開発と確認 | [開発の手引き](docs/development.md)、[API の受け入れ条件とテストの対応](docs/design/api-acceptance.md) |

## 使っている部品とライセンス

外部の部品は、ライセンスを確認してから使っています。確認の経緯は、[非機能要件の6章](docs/requirements/non-functional.md)にあります。

<details>
<summary>部品の一覧を見る</summary>

| 部品 | 使う場所 | ライセンス |
|---|---|---|
| kuromoji(`@patdx/kuromoji`) | 入力候補で、漢字の読みを調べる | Apache-2.0 |
| kuromoji の辞書(mecab-ipadic-2.7.0-20070801) | 同上。自分のサーバーから配る | 下の「辞書の著作権表示」のとおり |
| shadcn/ui の部品(`@base-ui/react`、`cn`、`tw-animate-css`) | ボタン、入力欄、選択など | MIT |
| `class-variance-authority` | 部品の見た目の切り替え | Apache-2.0 |
| Lucide(`lucide-react`) | アイコン | ISC |
| GSAP(`gsap`、`@gsap/react`) | 画面の動き | GSAP の標準の無料ライセンス |
| Playwright(`@playwright/test`。開発のときだけ) | 画面の自動テストと、操作の録画 | Apache-2.0 |
| sharp(Next.js と一緒に入る。開発のときだけ) | 録画を、動く画像(GIF)にする | Apache-2.0 |

</details>

### 辞書の著作権表示

漢字の読みを調べる辞書は、mecab-ipadic-2.7.0-20070801 です。

> Copyright 2000, 2001, 2002, 2003 Nara Institute of Science and Technology. All Rights Reserved.

著作権表示と無保証(NO WARRANTY)の条項の全文は [frontend/licenses/kuromoji-NOTICE.md](frontend/licenses/kuromoji-NOTICE.md) にあり、辞書と一緒に、画面と同じサーバーから配っています(`/dict/NOTICE.md`)。kuromoji 本体のライセンス文も、`/dict/LICENSE-2.0.txt` として配っています。
