# 技術選定

| 項目 | 内容 |
|---|---|
| 版 | 0.14 |
| 更新日 | 2026-12-24 |
| 状態 | 確認済み |
| 上位文書 | [要件定義書](requirements.md) |

## 1. 使う技術
版は、特に書かないものは 2026-12-10 時点です。FastAPI、pydantic-settings、httpx2 と画面の部品は 2026-12-11 に確認しました。確認元と、確認していない項目は、表の下に書きます。実際に使う版は、`package-lock.json`(画面)と `requirements.txt`(API)で固定します。

| 役割 | 技術 | 版 | ひとこと |
|---|---|---|---|
| 画面 | Next.js / React | 16.5.3 / 19.3.1 | React のフレームワーク |
| 画面の言語 | TypeScript | 6.0.3 | 型のある JavaScript |
| 画面の見た目 | Tailwind CSS / @tailwindcss/turbopack | 4.3.5 / 4.3.5 | CSS をクラス名で書く仕組みと、そのビルド用の部品 |
| 画面の動き | GSAP / @gsap/react | 3.15.1 / 2.1.2(2026-12-17 に導入。プロトタイプと同じ GSAP の版) | アニメーションの部品。**本番でも使う(決定)**。npm のパッケージとして導入し、ビルドに含める(CDN は使わない)。「動きを減らす」設定のときは動かさない |
| コードの検査 | ESLint / eslint-config-next | 10.16.0 / 16.5.3 | 書き方の誤りを見つける(開発のときだけ使う) |
| 画面の部品 | shadcn/ui(`shadcn` CLI 4.24.1、`@base-ui/react` 1.9.0、`class-variance-authority` 0.7.1、`cn` 0.5.2、`lucide-react` 1.94.0、`tw-animate-css` 1.5.0) | 2026-12-17 に導入。静的エクスポートで動くことを確認(下の「手元で動かして確認したこと」) | ボタンなどの部品のソースを、プロジェクトの中に入れて使う仕組み。**採用(決定)** |
| 検索の入力候補の読み | @patdx/kuromoji(kuromoji.js のフォーク) | 1.0.4(Apache-2.0。ライセンスは、非機能要件の6章) | 漢字の読みを調べる(F-12)。辞書を含めて、6章のとおり、自分のサーバーから配る |
| API | FastAPI / Uvicorn | 0.167 / 0.56 | Uvicorn は Python の実行サーバー |
| API の言語 | Python | 3.13 | |
| ORM | SQLAlchemy | 2.1 | テーブルを Python のクラスで扱う仕組み |
| DB の移行 | Alembic | 1.20 | テーブル定義の変更履歴を管理する |
| DB ドライバー | PyMySQL | 1.2 | 本体は Python だけで書かれている |
| 認証の追加部品 | cryptography | 51.0(確認時点の最新) | MySQL 8.4 の認証方式(`caching_sha2_password`)で PyMySQL が使う。`PyMySQL[rsa]` で導入する |
| 設定の読み込み | pydantic-settings | 2.16 | 環境変数と `.env` から設定を読む |
| テスト | pytest | 9.2 | Python のテストツール |
| コードの検査(書き方と整形) | ruff | 0.17.8(2026-12-22 に導入) | Python の書き方の誤りと、整形のずれを見つける。ESLint にあたる(開発のときだけ使う。EC2 には入れない)。設定は `backend/pyproject.toml` |
| コードの検査(型) | mypy(`pydantic.mypy` の追加部品を使う) | 2.5.0(2026-12-22 に導入) | Python の型の食い違いを見つける(開発のときだけ使う。EC2 には入れない) |
| テストの通信 | httpx2 | 2.18 | テストから API を呼ぶ部品。Starlette では `httpx` が非推奨になったため使う |
| 画面の自動テスト | Playwright(`@playwright/test`) | 1.66.1(2026-12-20 に導入。Apache-2.0) | Chrome を自動で動かして、画面の動きを確かめる(開発のときだけ使う。Chrome だけで動かす)。テスト専用の API(8101)・画面(3101)・DB(`recipe_test`)を自動で起動し、開発用のデータには触れない。記録(`test-results/` など)は Git に入れない |
| DB | MySQL | 8.4 LTS | LTS は長期サポート版 |
| ビルド | Node.js | 26 LTS | PC だけで使う |
| Web サーバー | nginx | OS のパッケージの版 | 画面の配信と `/api` の中継 |
| インフラの定義 | Terraform | 1.17(手元は 1.17.2) | AWS の構成をコードで書く |
| Terraform の AWS 用の部品 | AWS プロバイダー(`hashicorp/aws`) | 6.75(2026-12-23 に確認。導入した版は 6.75.0) | Terraform から AWS を操作する。DB のパスワードを保存しない `password_wo` は、5.88.0 以上で使える |

### 確認元

| 確認元 | 確認した項目 |
|---|---|
| npm(公開レジストリ)と `npm ls` | Next.js、React、TypeScript、Tailwind CSS、@tailwindcss/turbopack、ESLint、eslint-config-next |
| [ESLint の公式説明](https://eslint.org/version-support/) | v9 は 2026-08-06 から EOL、v10 が現行であること |
| PyPI(公開レジストリ) | FastAPI、Uvicorn、SQLAlchemy、Alembic、PyMySQL、cryptography、pydantic-settings、pytest、httpx2 |
| [Starlette の公式説明](https://starlette.dev/testclient/) | テストクライアントで `httpx` が非推奨で、`httpx2` が推奨されていること |
| PyMySQL の公式説明(PyPI 掲載) | `caching_sha2_password` には追加の部品(`PyMySQL[rsa]`)が必要なこと |
| endoflife.date(**第三者サイト**) | Python、Node.js、RDS for MySQL のサポート期間 |
| 手元の PC のコマンド | Terraform、Node.js、Python、MySQL の版 |
| npm のレジストリと、導入したパッケージの `package.json`(2026-12-17) | GSAP、@gsap/react、@patdx/kuromoji の最新版とライセンス、shadcn/ui の部品のライセンス |
| [GSAP の公式ページ](https://gsap.com/standard-license/)(料金、標準ライセンス、React の案内、`gsap.matchMedia()`) | GSAP のライセンスと、Next.js での使い方 |
| [shadcn/ui の公式ドキュメント](https://ui.shadcn.com/docs/installation/next) | Tailwind CSS 4、React 19 への対応、`init` の内容 |
| [kuromoji.js の `NOTICE.md`](https://github.com/patdx/kuromoji.js/blob/main/NOTICE.md) | 辞書の著作権表示 |
| 導入したパッケージの `package.json`(2026-12-20) | Playwright(`@playwright/test`、`playwright-core`)の版とライセンス(Apache-2.0) |
| [Terraform の公式説明(書き込み専用の引数)](https://developer.hashicorp.com/terraform/language/manage-sensitive-data/write-only)、[変数](https://developer.hashicorp.com/terraform/language/block/variable)(2026-12-23) | 書き込み専用の引数は 1.11 以上、`ephemeral` の変数は 1.10 以上。`tfstate` と `plan` に保存されないこと |
| [AWS プロバイダーの変更履歴(5系)](https://github.com/hashicorp/terraform-provider-aws/blob/release/5.x/CHANGELOG.md)、[6系への更新の案内](https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/guides/version-6-upgrade.html.markdown)、[`aws_db_instance` の説明](https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/r/db_instance.html.markdown)(2026-12-23) | `password_wo` が 5.88.0 で追加されたこと、使い方、6系の変更点 |

### ESLint の版と、残る警告
ESLint 9 系は 2026-08-06 から EOL(サポート終了)のため、現行の 10.16.0 を使います。

`eslint-config-next` 16.5.3 が内部で使う次の部品は、対応範囲(peer。一緒に使う部品の版の条件)が ESLint 9 までのため、インストール時に `ERESOLVE` の警告が出ます。

| 部品 | 版 |
|---|---|
| eslint-plugin-import | 2.32.0 |
| eslint-plugin-jsx-a11y | 6.10.2 |
| eslint-plugin-react | 7.37.5 |

2026-12-11 に、`npm run lint` がエラーなく終了することを確認しました。ただし、対応範囲外の組み合わせのため、すべての検査の規則が正しく動くことは保証されません。`eslint-config-next` の更新時に、警告が消えるかを確認します。

### 手元で動かして確認したこと
2026-12-11 に、次を確認しました。

| 確認した内容 | 結果 |
|---|---|
| TypeScript 6.0.3 と Next.js 16.5.1 で、`next build`(静的エクスポート)が成功する | 成功。`out/` に静的ファイルができた |
| 開発サーバー(3100番)から、`/api` が API(8100番)に中継される(rewrites) | 成功。`/api/health` が届いた |
| `npm run lint` | エラーなしで終了 |
| **shadcn/ui の導入(2026-12-17)**: `npx shadcn@latest init` のあと、ボタン部品を画面で使って `next build`(静的エクスポート)を実行 | 成功。`out/index.html` にボタンが出力された。`npm run lint` もエラーなし。試験用の変更は、元に戻した |
| **Terraform 1.17.2 と AWS プロバイダー 6.75.0(2026-12-23)**: `infra/` で `init`、`plan`、`apply`、`destroy` を実行 | 成功。この組み合わせで動く。6系が求める Terraform の最低の版は、公式のページに記載が見つからないため、不明のまま |
| **RDS の MySQL(2026-12-24)**: Terraform で `8.4` とだけ指定して作成 | 成功。8.4.13 が入った |
| **EC2 から RDS への接続(2026-12-24)**: EC2 に PyMySQL 1.2.4 と cryptography 51.0.1 を、できあいの部品だけを使う設定(`--only-binary=:all:`)で入れて接続 | 成功。コンパイルは不要だった。通信は TLS 1.3 で暗号化され、接続先の証明書も確かめられた |
| **AWS での、アプリ全体の動作(2026-12-24)**: `t3.micro`(メモリ 1GB)の EC2 1台で、nginx と API を動かし、RDS につなぐ | 成功。使っているメモリは約220MB で、余裕がある。詳しくは[インフラ構成](../deploy/infrastructure.md)の7.5 |
| **部品の脆弱性(2026-12-24)**: 本番で使う部品を、`npm audit --omit=dev` と `pip-audit`(2.10.1)で検査 | 既知の脆弱性なし |

### あとで確認するとしていた項目の結果

| 項目 | 結果 |
|---|---|
| `globals.css` の `--font-sans` が、自分自身を参照する形になっている(shadcn の `init` が生成)。文字のフォントが、意図どおりか | 直した。Windows の日本語のフォント(Yu Gothic UI、Meiryo)を指定している |
| GSAP を、Next.js の静的エクスポートで使う動き(`useGSAP`、動きを減らす設定の `gsap.matchMedia()`) | 動いた。画面の自動テスト([motion.spec.ts](../../frontend/e2e/motion.spec.ts))で確認し、静的エクスポートのビルドも成功した |

**Next.js の脆弱性(2026-12-24 に、[公式の発表](https://github.com/vercel/next.js/security/advisories)で確認)**: 2026-12-15 に7件が発表され、それまで使っていた 16.5.1 も対象の版でした(修正版は 16.5.2 以上)。**2026-12-24 に、16.5.3 へ更新しました**([イシュー #94](https://github.com/hmasu158648/RECIPEMANAGEMENT/issues/94))。`npm audit` には出ていなかったため、公式の発表も見る必要があります。

更新の前も、次の理由から、このアプリは影響を受けないと判断していました。

- 本番は静的ファイルだけを配り、Next.js のサーバーを動かさない。画像の最適化、middleware、Route Handler、Server Action は使っていない。
- `next/font/google` は使っていない。ビルドの出力先(`distDir`)を、公開するフォルダの中に置いていない。
- `<Link>` のリンク先は、アプリの中の決まった画面と、レシピの番号だけ。利用者が入力した文字は入らない。

### EC2 に入れるソフト
確認元は、[Amazon Linux 2023 のパッケージ一覧](https://docs.aws.amazon.com/linux/al2023/release-notes/all-packages-AL2023.12.html)(AWS 公式。2023.12.20261021 版)です。

| ソフト | パッケージ名 | 確認済み | 未確認 |
|---|---|---|---|
| Python 3.13 | `python3.13`、`python3.13-pip` | 一覧に掲載がある。導入して動いた(2026-12-24) | 3.13 の中の、細かい版 |
| nginx | `nginx` | 一覧に掲載がある。1.30.8 が入り、動いた(2026-12-23) | なし |

MySQL クライアントは入れません。DB の操作は、API と同じ PyMySQL で行います。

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

CORS(別の場所への通信の許可)の設定が不要になり、画面のコードは本番と開発で同じになります。静的エクスポートでは rewrites が使えないため、中継の設定は開発サーバーのときだけ有効にします。**この設定は、2026-12-11 に動くことを確認しました**(中継の設定は、`next.config.ts` で、開発サーバーのときだけ有効にしています)。

## 5. 使わないもの
- Docker は、手元の MySQL にだけ使います。EC2 では使いません(メモリの節約と、構成を簡単にするため)。
- Secrets Manager などの、EC2 と RDS 以外の AWS サービスは使いません。
- 外部の CDN からの読み込みは、本番では使いません(6章)。プロトタイプが CDN から読み込んでいる GSAP も、本番では、npm のパッケージとしてビルドに含めます。

## 6. 検索の入力候補の「読み」(F-12)
「や」と入力して「焼きりんご」を候補に出すため、漢字の読みを、画面側(ブラウザ)で調べます。**読みは保存せず、API と DB は変えません。**

**採用した方法: 辞書を、自分のサーバー(EC2 の nginx)から配る**

| 項目 | 内容 |
|---|---|
| 仕組み | kuromoji.js のフォーク `@patdx/kuromoji`(形態素解析)と、その辞書 |
| 辞書の置き場所 | ビルドのときに、辞書のファイルを画面のファイルと一緒に出力する。**辞書そのものは、Git に入れない**(約17.8MB のため。`.gitignore` に入れる) |
| 読み込み | 検索欄に初めて触れたときだけ。通信は、同じ場所(nginx)からなので、CORS の設定は要らない |
| 導入 | パッケージの導入(`npm install`)は、利用者が実行する |
| EC2 の構成 | 変えない(nginx で配るだけ。AWS のサービスは増えない) |

**プロトタイプでの試験結果(2026-12-17、Chrome、CDN から読み込み)**

| 項目 | 結果 |
|---|---|
| 辞書 | 12ファイル。圧縮のまま約17.8MB(転送量 17,813 KB) |
| 読み込み時間 | 1.1秒(キャッシュ無効の初回) |
| 候補の確認 | 「や」「やき」「じゃ」「にく」「たま」「バラ」「生姜」「しょうが」で、期待どおり。読み間違いは見つからなかった |

**比べた他の方法**

| 方法 | 判断 |
|---|---|
| API が読みを返す(Python のライブラリ) | 不採用。入力のたびに通信が起きる。API が増える |
| 料理の漢字だけの小さな読みの表を自作 | 不採用。表にない漢字は、読めない。保守が要る |
| 外部の CDN から読み込み(プロトタイプの方法) | 本番では不採用。外部のサービスに頼らず、改ざんの心配をなくすため |

**実装の前に確認すること(未確認)**
- ~~`@patdx/kuromoji` 本体と、辞書のライセンス~~ → 確認した(2026-12-17)。本体は Apache-2.0、辞書は NAIST の著作権表示つき。**導入したパッケージに `NOTICE.md` が入っていないため、公式のリポジトリから取得して、辞書と一緒に配る**。詳しくは、[非機能要件](non-functional.md)の6.1。
- ~~本番のビルドで、辞書を出力先へ入れる具体的な方法と、静的エクスポートで動くこと~~ → 確認した。ビルドの前に `frontend/public/dict/` へ自動でコピーし、`out/` に含める。
- 版の固定(`package.json` と、`package-lock.json`)。
- ~~nginx で、`.dat.gz` を二重に圧縮しないこと、長めにキャッシュすること~~ → 確認した(2026-12-24。手元の nginx に、本番と同じ設定を入れて確認)。
- ブラウザのメモリの使用量(辞書を展開したときの量)。→ 計測していない。
- 辞書の読み込みに失敗したときも、文字の一致だけで候補が出ること(プロトタイプで確認済みの動きを、本番でも保つ)。
