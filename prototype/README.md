# 画面のプロトタイプ

[画面仕様](../docs/requirements/screens.md)をもとに作った、**見た目と操作を試すための試作品**です。HTML、CSS、JavaScript だけで動きます。

> **本番の画面ではありません。** 本番の画面は、`frontend/`(Next.js)で作ります。このプロトタイプのコードは、そのまま本番には使いません。試して気づいたことを、仕様の文書と本番の画面に反映するために使います。

## 開き方

[index.html](index.html) を、Chrome で開きます(ダブルクリックでよく、サーバーの起動は不要です)。

- アニメーションに使う GSAP を、インターネットから読み込みます。つながっていなくても、アニメーションなしで動きます。
- データは、このブラウザの中(localStorage)だけに保存します。ブラウザのデータを消すと、なくなります。

## できること

| 内容 | 対応する仕様 |
|---|---|
| 一覧、詳細、登録、編集、削除 | S-01〜S-04、F-01〜F-05 |
| カテゴリ、お気に入り(しおり)での絞り込み | F-06、F-07 |
| レシピ名・材料名での検索(複数の言葉は、すべてを含む) | F-08 |
| 材料と手順の行の追加、挿入([＋])、入れ替え([↑][↓])、削除 | F-01 |
| 入力の検査(必須、文字数、数量と単位の組み合わせなど) | F-01、[DB 設計](../docs/design/database.md) |
| 数量の分数入力(`1/2`、`1 1/2`)と、分数での表示。文字の入力欄の Enter では保存しない | F-01 |
| 入力を変えたあとで画面を離れるときの確認(リンク、「戻る」、タブを閉じる・再読み込み) | F-01 |
| 検索の件数と、検索欄の [×] | F-08、S-01 |
| 検索の入力候補(入力の途中に、レシピ名と材料名を表示。漢字は読みでも見つかる) | F-12 |
| 一覧の並び替え(新しい順、古い順、名前順、調理時間が短い順) | F-11 |
| 全レシピの書き出し(JSON ファイル。0件のときは押せない) | F-09 |
| 作成日・更新日の表示(詳細だけ。日本時間。編集で更新日だけが変わる。お気に入りでは変わらない) | F-03 |
| レシピの複製(詳細の [複製]。名前の末尾に「(コピー)」。お気に入りは引き継がない) | F-10 |
| 料理中の「済み」の印(材料と手順を押すと、取り消し線。保存しない) | F-03 |
| 登録・保存・削除のお知らせ(3秒で消える) | [画面仕様](../docs/requirements/screens.md)の6章 |
| 接続エラーの表示、読み込み中の表示(画面上部のチェックで再現) | [画面仕様](../docs/requirements/screens.md)の6章 |
| 見本データ(56件)に戻す(画面上部のボタン) | |

画面上部の灰色の帯は、プロトタイプ専用の操作欄です。本番の画面にはありません。

## 本番との違い

| 項目 | プロトタイプ | 本番 |
|---|---|---|
| データの保存先 | ブラウザの localStorage | MySQL(API 経由) |
| 検索 | JavaScript で、文字の違いを**近似**して判定 | MySQL の照合順序(`utf8mb4_0900_as_ci`) |
| 画面の移動 | URL の `#` 以降を使う | `/recipes/detail?id=番号` など |
| アニメーション、アイコン | あり(試験的) | 仕様に書いたものだけ |
| 「戻る」での確認 | URL を元に戻して止める(履歴が少し増えることがある) | Next.js で、履歴を壊さないように作る |
| 名前順 | 検索と同じ文字の扱いで、文字の並びで比べる | MySQL の照合順序 |

検索の近似は、ひらがなとカタカナ、英字の大文字と小文字、全角と半角を同じとみなし、濁点は区別します。半角カナの濁点つき(「ﾀﾏｺﾞ」)は、一致しません。細かい違いが残る可能性があるため、本番の検索の結果は、MySQL で確認します。

## 試験的な機能(仕様には、まだ書いていません)

- 料理名・材料名に合わせた絵文字のアイコン(カテゴリ、料理名、主菜の中心の食材から自動で決める)
- しおりを押したときの、塗りが徐々に変わる動き
- 画面の切り替え、一覧の行、行の追加と削除などの、GSAP によるアニメーション(「動きを減らす」設定のときは動かさない)
- 検索の入力候補の「読み」(漢字を、ひらがなで見つけるため)。外部の kuromoji(形態素解析。フォーク版 `@patdx/kuromoji` 1.0.4)を、jsDelivr(CDN)から、**検索欄に初めて触れたときだけ**読み込みます。
  - 辞書は gzip 圧縮で**約17.8MB**(12ファイルの合計)です。初回は、読み込みに時間がかかります。実際の時間と大きさは、画面上部の「読み:」に表示し、ブラウザの開発者ツール(Network)でも確認できます。
  - 読み込めなくても、文字の一致だけで候補を出します。
  - ライセンスは、導入の前に確認が要ります(未確認)。この CDN の読み込みに `integrity` は付けていません。本番に使う場合は、方法を相談して決めます。

## 使っているもの

| 名前 | 用途 | ライセンス |
|---|---|---|
| [GSAP](https://gsap.com/) 3.15.1 | アニメーション。cdnjs から読み込む(版を固定し、`integrity` で改ざんを検出する) | GreenSock Standard "No Charge" License |
| [Lucide](https://lucide.dev/) の「bookmark」 | しおりの形(SVG の線の情報を、コードに直接書いている) | ISC |
| 絵文字 | アイコン | OS やブラウザのフォントによる |

### Lucide のライセンス表記

しおりの形は、[Lucide](https://lucide.dev/license) の「bookmark」を、コードに書き写したものです(公式のリポジトリのファイルで、形を確認しました)。ISC ライセンスの条件に従い、著作権とライセンスの表示を載せます。

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## 動作の確認

次のことを、Chrome で試してください。

1. 一覧で、「卵」を検索する(「たまご」と書いたレシピは、出ない。仕様どおり)。
2. [新規登録] で、何も入れずに [保存] して、理由が出る。
3. 手順を3つ入れて、2つ目の [＋] で間に挿入し、[↑] [↓] で入れ替えて、保存する。
4. しおりを押して、「お気に入りのみ」で絞り込む。再読み込みしても、状態が残る。
5. 画面上部の「接続エラーを再現する」にチェックして、保存や読み込みを試す。
