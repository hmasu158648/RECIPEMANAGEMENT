# 技術選定

| 項目 | 内容 |
|---|---|
| 版 | 0.2 |
| 更新日 | 2026-12-11 |
| 状態 | 確認済み |
| 上位文書 | [要件定義書](requirements.md) |

## 1. 使う技術
版は、特に書かないものは 2026-12-10 時点です。FastAPI、pydantic-settings、httpx2 は 2026-12-11 に確認しました。確認元と、確認していない項目は、表の下に書きます。実際に使う版は、開発の開始時に設定ファイルで固定します。

| 役割 | 技術 | 版 | ひとこと |
|---|---|---|---|
| 画面 | Next.js / React | 16.5 / 19.3 | React のフレームワーク |
| 画面の言語 | TypeScript | 6.0 系(確認時点の最新は 6.0.3) | 型のある JavaScript |
| 画面の見た目 | Tailwind CSS | 4.3 | CSS をクラス名で書く仕組み |
| API | FastAPI / Uvicorn | 0.167 / 0.56 | Uvicorn は Python の実行サーバー |
| API の言語 | Python | 3.13 | |
| ORM | SQLAlchemy | 2.1 | テーブルを Python のクラスで扱う仕組み |
| DB の移行 | Alembic | 1.20 | テーブル定義の変更履歴を管理する |
| DB ドライバー | PyMySQL | 1.2 | 本体は Python だけで書かれている |
| 認証の追加部品 | cryptography | 51.0(確認時点の最新) | MySQL 8.4 の認証方式(`caching_sha2_password`)で PyMySQL が使う。`PyMySQL[rsa]` で導入する |
| 設定の読み込み | pydantic-settings | 2.16 | 環境変数と `.env` から設定を読む |
| テスト | pytest | 9.2 | Python のテストツール |
| テストの通信 | httpx2 | 2.18 | テストから API を呼ぶ部品。Starlette では `httpx` が非推奨になったため使う |
| DB | MySQL | 8.4 LTS | LTS は長期サポート版 |
| ビルド | Node.js | 26 LTS | PC だけで使う |
| Web サーバー | nginx | OS のパッケージの版 | 画面の配信と `/api` の中継 |
| インフラの定義 | Terraform | 1.17(手元は 1.17.2) | AWS の構成をコードで書く |

### 確認元

| 確認元 | 確認した項目 |
|---|---|
| npm(公開レジストリ) | Next.js、React、TypeScript、Tailwind CSS |
| PyPI(公開レジストリ) | FastAPI、Uvicorn、SQLAlchemy、Alembic、PyMySQL、cryptography、pydantic-settings、pytest、httpx2 |
| [Starlette の公式説明](https://starlette.dev/testclient/) | テストクライアントで `httpx` が非推奨で、`httpx2` が推奨されていること |
| PyMySQL の公式説明(PyPI 掲載) | `caching_sha2_password` には追加の部品(`PyMySQL[rsa]`)が必要なこと |
| endoflife.date(**第三者サイト**) | Python、Node.js、RDS for MySQL のサポート期間 |
| 手元の PC のコマンド | Terraform、Node.js、Python、MySQL の版 |

### 確認していない項目

| 項目 | 確認する時期 |
|---|---|
| AWS プロバイダー(Terraform の AWS 用の部品)の版と、`password_wo` に必要な条件 | フェーズ6の前に、公式情報で確認 |
| RDS で実際に選べる MySQL 8.4 の版 | フェーズ6で、AWS CLI で確認 |
| TypeScript 6.0 と Next.js の組み合わせ | フェーズ3で、実際にビルドして確認 |
| cryptography が EC2 で、コンパイルなしで導入できるか | フェーズ7で確認 |

Next.js は、2026-12-15 にセキュリティ更新が予告されているという情報があります(**第三者サイト**の情報で、公式では未確認)。導入時に公式情報で再確認し、更新版があればそれを使います。

### EC2 に入れるソフト
確認元は、[Amazon Linux 2023 のパッケージ一覧](https://docs.aws.amazon.com/linux/al2023/release-notes/all-packages-AL2023.12.html)(AWS 公式。2023.12.20261021 版)です。

| ソフト | パッケージ名 | 確認済み | 未確認 |
|---|---|---|---|
| Python 3.13 | `python3.13`、`python3.13-pip` | 一覧に掲載がある | 導入される版、実際の導入 |
| nginx | `nginx` | 一覧に掲載がある | 導入される版、実際の導入 |
| MySQL クライアント(MariaDB 版) | `mariadb105` などを想定 | 一覧に MariaDB 系のパッケージの掲載がある | どのパッケージを使うか、RDS の MySQL 8.4 に接続できるか |

未確認の項目は、フェーズ7で EC2 上で確認します。

## 2. 選んだ理由

| 技術 | 理由 |
|---|---|
| Next.js | 課題の指定 |
| TypeScript | 前回も使っており、継続してよい条件。型で誤りに気づける。7系は出たばかりで、Next.js との組み合わせを確認していないため、6系から始める |
| FastAPI | Python を学習中。入力の検査と API の仕様書(`/docs`)の自動生成がある |
| MySQL | 無料で使えて、RDS にもある。前回の PostgreSQL と別のもの |

### 比べた候補:Ruby on Rails(API モード)
CRUD(登録・表示・更新・削除)を速く作れますが、Ruby を新しく学ぶ必要があります。小さな EC2 では、メモリや部品のコンパイルの負担が大きくなる可能性があります(実測はしていません)。そのため FastAPI を選びました。

## 3. 画面の配信方式
**静的エクスポート**(`output: 'export'`。画面を事前にファイルにする方式)を使い、nginx で配信します。

| 方式 | EC2 で動くもの | 判断 |
|---|---|---|
| 静的エクスポート | nginx | **採用**。メモリをほとんど使わない |
| SSR(アクセスのたびにサーバーで画面を作る) | nginx と Node.js | 不採用。1GB の EC2 では、メモリの余裕が小さくなる |

この方式の制限と対応は、次のとおりです。

| 制限 | 対応 |
|---|---|
| 事前に分からない番号の URL(`/recipes/3`)を作れない | `/recipes/detail?id=3` の形にする |
| サーバー側の処理(Server Actions など)が使えない | データの処理は、すべて FastAPI で行う |
| 画像の自動最適化が使えない | 今回は画像を扱わない |

## 4. 画面から API を呼ぶ方法
画面は、常に同じ場所の `/api/...` を呼びます。

| 環境 | `/api` を API に届ける方法 |
|---|---|
| 本番 | nginx が中継する |
| 開発 | Next.js の開発サーバーが中継する(rewrites) |

CORS(別の場所への通信の許可)の設定が不要になり、画面のコードは本番と開発で同じになります。静的エクスポートでは rewrites が使えないため、中継の設定は開発サーバーのときだけ有効にします。**この設定が動くかは、フェーズ3で確認します。** 動かない場合は、開発時だけ CORS を許可する方法に変えます。

## 5. 使わないもの
- Docker は、手元の MySQL にだけ使います。EC2 では使いません(メモリの節約と、構成を簡単にするため)。
- Secrets Manager などの、EC2 と RDS 以外の AWS サービスは使いません。
