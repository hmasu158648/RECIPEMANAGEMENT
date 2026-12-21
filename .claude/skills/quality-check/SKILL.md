---
name: quality-check
description: レシピ管理アプリの品質チェック。コードの検査(ruff、mypy、ESLint、型、テスト)を流し、FastAPI・React・Next.js の標準から外れた書き方を指摘し、文書と実装の食い違いを直す。「品質チェック」「コードの検査」「標準から外れていないか」「文書を実装に合わせて」と言われたときに使う。
---

# 品質チェック

結果は、日本語で、専門用語に短い説明を添えて報告する。直す前に、見つけたものの一覧を見せる。

## 進め方(必ず、この順番)
1. **イシューを作る**(確認なしでよい。本文に、個人情報、秘密情報、IP、アカウント ID、ローカルのパスを書かない)。
2. **ブランチを切る**(`main` から。`chore/…` や `docs/…`)。`main` へ直接コミットしない。
3. 1〜3章を行う。直す前に、見つけたものを報告する。
4. 直したら、コミットは「コミットしてください」と言われてから。`push` と PR の作成、マージも、指示があってから。
5. 文書を直したときは、状態を「確認待ち」に戻す(「確認済み」にするのは、利用者が言ったときだけ)。

## 1. 自動の検査
MySQL が動いていること(`docker compose up -d db`)。

```bash
# API(backend フォルダ。仮想環境は backend/.venv)
.venv/Scripts/python.exe -m ruff check .            # 書き方
.venv/Scripts/python.exe -m ruff format --check .   # 整形のずれ(直すときは --check を外す)
.venv/Scripts/python.exe -m mypy                    # 型
.venv/Scripts/python.exe -m pytest -q               # API のテスト

# 画面(frontend フォルダ)
npm run lint                                        # ESLint(警告も 0 件にする)
npx tsc --noEmit                                    # 型
npm run build                                       # 本番用のビルド(静的エクスポート)
npm run e2e                                         # 画面の自動テスト(Chrome。数分かかる)
```

- ruff と mypy の設定は `backend/pyproject.toml`。無視(`# noqa`、`# type: ignore`)を足すときは、理由をコメントに書く。
- `npm install`、`npm ci`、`npx shadcn add`、`npx playwright install` は、**利用者が実行する**。Claude は実行しない。
- テストが失敗したら、**画面や API の不具合か、テストの書き方の誤りか**を分けて報告する。不具合を、テストの側を緩めて隠さない。

## 2. 標準との照らし合わせ(目で見る)
**API(FastAPI、SQLAlchemy、pydantic)**
- `Depends` は、引数の既定値ではなく `Annotated[型, Depends(...)]` の形。
- 同期の処理(`def`)の中で、`await` や非同期の道具を混ぜていない。DB は同期の SQLAlchemy。
- 入力の検査は pydantic に集める。DB の読み書きは `services.py`、HTTP の形は `routers/`、エラーの形は `errors.py` に分ける。
- トランザクション(まとめて成功か、まとめて取り消し)の境界が、1つの操作にそろっている。
- エラーの応答に、内部情報(例外の文章、接続先)を出していない。SQL は、値を結合せず、パラメータで渡している。
- 秘密情報は環境変数(`SecretStr`)で読み、コードに書かない。

**画面(React、Next.js、TypeScript)**
- `"use client"` は必要なファイルだけ。Next.js の文書(`frontend/node_modules/next/dist/docs/`)の規約に従う。
- `useEffect` は、外の仕組みと合わせるときだけ(計算で済むものは、描画の中で)。依存配列が正しく、後始末(`return`)がある。
- 状態は、必要な場所だけに持つ(`app-provider.tsx` に置くのは、画面をまたぐものだけ)。
- アクセシビリティ: ボタンやリンクに名前がある、色だけに頼らない、キーボードで操作できる、動きを減らす設定を守る(`canAnimate()`)。
- API の呼び出しは `src/lib/api.ts` を通す。画面の中に、`fetch` を直接書かない。
- TypeScript は `strict`。`any` や `as` の乱用がない。

**全体**
- 同じ処理の重複、長すぎるファイル(目安: 500行)、使われていないコードがない。
- 依存パッケージ: 使っていないもの、開発用なのに本番の依存に入っているもの、版の固定漏れがない(`package-lock.json`、`requirements.txt`)。

## 3. 文書と実装の突き合わせ
対象: `docs/requirements/*.md`、`docs/design/*.md`、`docs/deploy/*.md`、`README.md`。

1. **文書にあって、実装に無いもの**(例: 文書に書いたリンクや機能が、画面に無い)。
2. **実装にあって、文書に無いもの**(例: 画面のタイトル、動き、初期の選択)。
3. **数や版の食い違い**(テストの件数、パッケージの版、ポート、API の応答の形、エラーの文章)。
4. 方針: **文書を、実装に合わせて直す**。ただし、実装の方が誤り(要件を満たしていない)なら、直さずに報告して、利用者に決めてもらう。
5. 章番号を変えたら、ほかの文書の参照(`screens.md の6章` など)も `grep` で探して直す。
6. 直した文書は、版を1つ上げ、更新日を今日にし、状態を「確認待ち」にする。

## このプロジェクトで、気をつけること
- **改行コード**: Windows で Python から書き換えると、LF のファイルが CRLF に変わり、差分が全行になる。書き換えのあとに `git diff --stat` を見て、変更の行数が実際の変更と合っているかを確かめる。ファイルが LF か CRLF かは、`git show main:パス | file -` で調べる。
- **公開リポジトリ**: `push` の前に、追加した行を調べる(`git diff main...HEAD` の `+` の行に、個人情報、秘密情報、IP、アカウント ID、ローカルのパスがないか)。
- `.env`、`*.tfvars`、`*.tfstate*`、`*.pem` などは読まない。
- 画面 3100、API 8100、MySQL 3307(テストは API 8101、画面 3101)。8080、5173、5432 は使わない。
