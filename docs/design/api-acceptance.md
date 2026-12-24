# API の受け入れ条件とテストの対応

| 項目 | 内容 |
|---|---|
| 版 | 0.3 |
| 更新日 | 2026-12-24 |
| 状態 | 確認待ち |
| 上位文書 | [機能要件](../requirements/functional.md)、[API 設計](api.md) |

[機能要件](../requirements/functional.md)の受け入れ条件のうち、**API(バックエンド)が関わるもの**が、どのテストで確認できているかをまとめた表です。API のテストは134件で、すべて通っています(2026-12-24)。

## 1. 見方

| 印 | 意味 |
|---|---|
| テスト名 | `backend/tests/` の pytest で確認済み |
| 画面 | 画面だけの条件。フェーズ5で、画面の自動テスト(`frontend/e2e/`)で確認済み |
| nginx / AWS | 本番の構成の条件。フェーズ7で、AWS 上で確認済み([インフラ構成](../deploy/infrastructure.md)の7.5) |

テスト名の前の記号は、ファイルを表します。

| 記号 | ファイル |
|---|---|
| 登録 | [test_recipes_create.py](../../backend/tests/test_recipes_create.py) |
| 一覧 | [test_recipes_list.py](../../backend/tests/test_recipes_list.py) |
| 更新 | [test_recipes_update.py](../../backend/tests/test_recipes_update.py)(編集・削除・お気に入り・書き出し) |
| 土台 | [test_categories.py](../../backend/tests/test_categories.py)、[test_errors.py](../../backend/tests/test_errors.py)、[test_health.py](../../backend/tests/test_health.py) |

## 2. 機能ごとの対応

### F-01 レシピの登録

| 受け入れ条件 | 確認の方法 |
|---|---|
| 必須項目を入力して保存すると登録され、詳細が表示される | 登録: `test_create_returns_201_and_the_saved_recipe`、`test_detail_returns_the_same_content`。「登録しました」の表示は画面 |
| 必須項目が空(空白だけも空)だと、保存されず、足りない項目が分かる | 登録: `test_invalid_input_is_422_with_the_field_and_a_reason`、`test_missing_required_fields_say_which_are_missing`、`test_a_rejected_request_registers_nothing` |
| 文字数・調理時間・人数の上限を超えると、保存されず、理由が出る | 登録: `test_invalid_input_is_422_with_the_field_and_a_reason`、`test_limits_are_accepted_at_the_boundary`(上限ちょうどは登録できる) |
| 数量・グラム数の範囲と、小数の桁数 | 登録: `test_quantity_and_grams_out_of_range_are_rejected`、`test_quantity_and_grams_are_json_numbers_and_null_when_empty` |
| 前後の空白(全角を含む)は除かれ、空の任意項目は「なし」になる。任意の項目は省略できる | 登録: `test_text_is_trimmed_including_full_width_spaces_and_blank_optional_text_becomes_null`、`test_optional_fields_can_be_omitted` |
| 数量は「0.5」「1/2」「1 1/2」で入力できる | 分数は画面で小数に直してから送る(API は数値だけ)。**画面**。API は、数値の受け取りまで確認済み |
| 数量と単位の組み合わせ(保存できる・できない) | 登録: `test_quantity_and_unit_combinations_that_are_not_allowed`(できない4通り)、`test_quantity_and_grams_are_json_numbers_and_null_when_empty`(できる場合) |
| 材料と手順は、1〜50件で保存できる | 登録: `test_limits_are_accepted_at_the_boundary`(50件)、`test_invalid_input_is_422_with_the_field_and_a_reason`(0件・51件) |
| 挿入と入れ替えの操作 | 操作は**画面** |
| 画面の上からの順番で保存され、その順に表示される | 登録: `test_ingredients_and_steps_keep_the_sent_order`(送った配列の順で保存)。画面の並びは画面 |
| 保存せずに離れると確認が出る | **画面** |

### F-02 レシピの一覧

| 受け入れ条件 | 確認の方法 |
|---|---|
| 初期状態では、新しく登録した順に表示される | 一覧: `test_default_order_is_newest_first` |
| レシピ名、カテゴリ、調理時間、お気に入りの状態が表示される | 一覧: `test_list_item_has_only_the_fields_for_the_list`。表示は画面 |
| 0件の場合は、その旨と登録への案内が出る | 一覧: `test_empty_list_is_an_empty_array`。案内の表示は画面 |

### F-03 レシピの詳細

| 受け入れ条件 | 確認の方法 |
|---|---|
| 全項目が表示される。材料と手順は登録した順 | 登録: `test_detail_returns_the_same_content`、`test_ingredients_and_steps_keep_the_sent_order` |
| 存在しないレシピは「見つかりません」 | 登録: `test_detail_of_an_unknown_or_invalid_id_is_404` |
| 作成日・更新日が日本時間で表示される(一覧には出ない) | API は UTC(秒まで・末尾 Z): 登録: `test_dates_are_utc_seconds_with_z_and_equal_right_after_creation`。日本時間への変換と表示は**画面** |
| 登録直後は作成日と更新日が同じ。編集すると更新日だけ変わる | 登録: `test_dates_are_utc_seconds_with_z_and_equal_right_after_creation`。更新: `test_update_changes_only_updated_at_and_keeps_created_at_and_favorite` |
| 複製したレシピの作成日は、複製した日時 | 複製は、新規の登録と同じ(登録のテストと同じ)。**画面**で、複製の流れを確認 |
| お気に入りを切り替えても、更新日は変わらない | 更新: `test_favorite_can_be_turned_on_and_off_and_updated_at_does_not_change` |
| 材料や手順を押すと「済み」の印が付く(保存しない) | **画面** |

### F-04 レシピの編集

| 受け入れ条件 | 確認の方法 |
|---|---|
| 登録済みの内容で編集でき、保存すると一覧と詳細に反映される | 更新: `test_update_replaces_all_fields_ingredients_and_steps`、`test_update_can_keep_the_same_positions_without_conflict`。入力欄への表示と「保存しました」は画面 |
| 入力の条件は F-01 と同じ | 更新: `test_update_with_invalid_input_is_422_and_changes_nothing`(登録と同じ検査を使う) |
| 途中で失敗したときは、元の内容のまま | 更新: `test_update_failure_halfway_rolls_back_to_the_original` |
| 存在しない番号 | 更新: `test_update_of_an_unknown_or_invalid_id_is_404` |
| 保存せずに戻ると、内容は変わらない | **画面**(API は呼ばない) |

### F-05 レシピの削除

| 受け入れ条件 | 確認の方法 |
|---|---|
| 「はい」で削除され、一覧に出なくなる。材料と手順も消える | 更新: `test_delete_removes_the_recipe_with_its_ingredients_and_steps` |
| 存在しない番号 | 更新: `test_delete_of_an_unknown_or_invalid_id_is_404` |
| 削除の前に確認が出る。「いいえ」で削除されない | **画面** |

### F-06 カテゴリで絞り込み

| 受け入れ条件 | 確認の方法 |
|---|---|
| カテゴリを選ぶと、そのカテゴリだけ表示される。「すべて」で解除 | 一覧: `test_filter_by_category`(指定なしが「すべて」)、`test_unknown_category_gives_an_empty_array`。カテゴリ6件: 土台: `test_categories_in_display_order` |

### F-07 お気に入りの切り替えと絞り込み

| 受け入れ条件 | 確認の方法 |
|---|---|
| 登録と解除ができ、再読み込みしても保たれる | 更新: `test_favorite_can_be_turned_on_and_off_and_updated_at_does_not_change`(DB に保存され、詳細で確認) |
| 「お気に入りのみ」で絞り込める | 一覧: `test_filter_favorites_only`。更新: `test_favorite_is_reflected_in_the_favorite_filter` |
| 入力の誤り・存在しない番号 | 更新: `test_favorite_requires_true_or_false`、`test_favorite_of_an_unknown_or_invalid_id_is_404` |

### F-08 レシピ名・材料名で検索

| 受け入れ条件 | 確認の方法 |
|---|---|
| レシピ名・材料名の一部で検索できる | 一覧: `test_search_by_part_of_recipe_name_or_ingredient_name` |
| 「鶏肉 玉ねぎ」で両方を含むものだけ(全角の空白も) | 一覧: `test_multiple_words_must_all_match_with_half_or_full_width_space`、`test_each_word_may_match_the_name_or_a_different_ingredient` |
| 「卵」で「たまご」は出ない(逆も) | 一覧: `test_how_characters_are_compared` |
| 当たるレシピがない場合 | 一覧: `test_search_by_part_of_recipe_name_or_ingredient_name`(空の配列)。表示は画面 |
| 検索欄を空にすると全件に戻る | API は、言葉が空・空白だけのとき条件なし: 一覧: `test_empty_or_blank_query_means_no_condition`。自動で解除する動きは**画面** |
| 検索の言葉は100文字まで | 一覧: `test_query_over_100_characters_is_422` |
| カテゴリ・お気に入りとの組み合わせ(AND) | 一覧: `test_search_category_and_favorite_are_combined_with_and` |
| 注意事項: 文字の扱い12通り(濁点、半角カナ、小書き、英字) | 一覧: `test_how_characters_are_compared`(12通り) |
| `%`・`_`・`\` はただの文字 | 一覧: `test_percent_underscore_and_backslash_are_plain_characters` |

### F-09 レシピの書き出し

| 受け入れ条件 | 確認の方法 |
|---|---|
| 全レシピが入った JSON が返る。検索や絞り込みに影響されない | 更新: `test_export_has_every_recipe_oldest_first_without_ids_and_dates`、`test_export_ignores_search_parameters` |
| 内部の番号と日時が含まれない | 更新: `test_export_has_every_recipe_oldest_first_without_ids_and_dates` |
| `/export` が番号として扱われない。0件のときは空の配列 | 更新: `test_export_is_not_taken_as_an_id_and_empty_is_an_empty_array` |
| ファイルとして保存される。0件のとき押せない。失敗のメッセージ | **画面** |

### F-10 レシピの複製

| 受け入れ条件 | 確認の方法 |
|---|---|
| 元の内容が入った登録画面が開き、名前に「(コピー)」が付く | **画面** |
| 保存すると、別の新しいレシピとして登録される。お気に入りは未登録 | 登録: `test_same_name_can_be_registered_twice`(同じ名前でも別のレシピ)、`test_is_favorite_in_the_request_is_ignored`(登録時は常に未登録) |
| キャンセルで元の詳細へ戻る。存在しない元のレシピ | **画面**。存在しない番号の取得は、登録: `test_detail_of_an_unknown_or_invalid_id_is_404` |

### F-11 一覧の並び替え

| 受け入れ条件 | 確認の方法 |
|---|---|
| 4つの並び順で表示される | 一覧: `test_sort_newest_and_oldest`、`test_sort_by_name_ignores_case_and_kana_type_and_ties_are_newest_first`、`test_sort_by_cook_minutes_puts_unset_last_and_ties_are_newest_first` |
| 同じ値のときは、新しい順 | 上の名前順・調理時間順のテスト |
| 検索・絞り込みと組み合わせられる | 一覧: `test_sort_is_combined_with_search` |
| 不正な並び順 | 一覧: `test_invalid_sort_is_422` |
| 詳細から戻っても保たれる | **画面** |

### F-12 検索の入力候補

| 受け入れ条件 | 確認の方法 |
|---|---|
| 候補の元データ(全レシピの名前と材料名)が取得できる | 更新: `test_export_has_every_recipe_oldest_first_without_ids_and_dates`(書き出し API を使う。[API 設計](api.md)の3.3.1) |
| 候補の表示、読み、選択、Esc、読めなかったときの動き | すべて**画面**(読みは画面側で調べる。API と DB は関わらない) |

## 3. 横断の確認(セキュリティ・エラー)

| 確認すること | 確認の方法 |
|---|---|
| `<script>` が、ただの文字として保存・返却される(XSS への備え) | 登録: `test_script_tags_are_stored_as_plain_text_and_returned_as_json`。画面で実行されないことは、[security.spec.ts](../../frontend/e2e/security.spec.ts) |
| SQL の文字が、ただの文字になる(SQL インジェクションへの備え) | 登録: `test_sql_in_input_is_just_text`。一覧: `test_sql_in_the_query_is_just_text` |
| JSON 以外の形式(`text/plain`)の登録が拒否される(CSRF への備え) | 登録: `test_json_body_sent_as_text_plain_is_rejected` |
| 404(不正な番号を含む)、422(欄ごとの理由)、500(内部情報を出さない) | 土台: `test_missing_item_is_404`、`test_id_that_is_not_an_integer_is_404`、`test_invalid_input_is_422_with_field_and_message`、`test_unexpected_error_is_500_without_internal_details`。各 API の404のテスト |
| `/api/health` が、DB に接続できるとき200、できないとき503 | 土台: `test_health_ok`、`test_health_unavailable` |
| 4テーブルの照合順序が `utf8mb4_0900_as_ci` | 土台: `test_all_tables_use_the_required_collation` |
| 大きすぎるリクエストが拒否される(1MB) | **nginx / AWS**: 1MB を超えると413(2026-12-24) |
| セキュリティヘッダー、CSRF 対策の本番の設定 | **nginx / AWS**: ヘッダーが付き、JSON 以外の登録は422(2026-12-24) |
| `pip-audit`(脆弱性の検査) | デプロイの前に実行し、既知の脆弱性なし。提出の前にも、もう一度実行し、同じ結果だった(どちらも2026-12-24) |

## 4. まだ確認していないこと

| 項目 | 確認する時期 |
|---|---|
| 件数が100件を大きく超えたときの、一覧・書き出しの速さ | 100件では、目安に収まることを確認した([非機能要件](../requirements/non-functional.md)の1章)。それ以上は、必要になったときに |
