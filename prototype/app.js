"use strict";

// 画面仕様(docs/requirements/screens.md)を確かめるための試作品です。
// API と DB の代わりに、ブラウザの localStorage を使います。

const STORAGE_KEY = "recipe-prototype-v1";
const CATEGORIES = ["主菜", "副菜", "汁物", "主食", "デザート", "その他"];
const CATEGORY_ICONS = { 主菜: "🍖", 副菜: "🥗", 汁物: "🍲", 主食: "🍚", デザート: "🍰", その他: "🥣" };
const withIcon = (category) => `${CATEGORY_ICONS[category] ?? ""} ${category}`.trim();

// 料理のアイコンは、次の順で決める。上にあるものほど優先。
// 1. レシピ名に、料理の名前(カレー、スパゲッティなど)があれば、その料理のアイコン(全カテゴリ)
// 2. 主菜は、レシピ名と材料名から、中心になりそうな食材のアイコン
// 3. どれにも当たらないときは、カテゴリのアイコン
// 麺類を先に調べる(カレーうどんは、カレーではなく麺類にする)。
const DISH_ICONS = [
  ["🍜", ["ラーメン", "うどん", "そば", "そうめん", "冷麺"]],
  ["🍝", ["スパゲッティ", "スパゲティ", "パスタ", "ナポリタン", "ミートソース", "カルボナーラ", "ペペロンチーノ"]],
  ["🍛", ["カレー", "ハヤシ"]],
  ["🍙", ["おにぎり", "おむすび"]],
  ["🍣", ["寿司", "すし", "ちらし"]],
  ["🍳", ["オムライス", "オムレツ", "目玉焼き", "卵焼き", "たまご焼き", "だし巻き"]],
  ["🥟", ["餃子", "ぎょうざ", "シュウマイ"]],
  ["🍤", ["天ぷら", "エビフライ", "かき揚げ"]],
  ["🍗", ["から揚げ", "唐揚げ", "チキン"]],
  ["🍕", ["ピザ"]],
  ["🥪", ["サンドイッチ"]],
  ["🥞", ["ホットケーキ", "パンケーキ"]],
  ["🍮", ["プリン", "ゼリー"]],
  ["🍰", ["ケーキ", "タルト"]],
  ["🍨", ["アイス"]],
  ["🍪", ["クッキー"]],
  ["🍡", ["団子", "だんご", "白玉"]],
  ["🍎", ["りんご"]],
  ["🍌", ["バナナ"]],
  ["🥛", ["ヨーグルト"]],
  ["🥗", ["サラダ", "コールスロー", "マリネ"]],
  ["🥒", ["ピクルス"]],
  ["🍲", ["鍋", "シチュー", "おでん"]],
  ["🍚", ["チャーハン", "炒飯", "ピラフ", "丼", "リゾット", "雑炊", "ごはん", "ご飯"]],
];

const INGREDIENT_ICONS = [
  ["🐟", ["魚", "鮭", "さけ", "サーモン", "さば", "サバ", "鯖", "ぶり", "ブリ", "鰤", "たら", "鱈", "あじ", "鯵", "いわし", "鰯", "さんま", "秋刀魚", "まぐろ", "マグロ", "鯛", "かれい"]],
  ["🦐", ["えび", "エビ", "海老"]],
  ["🦑", ["いか", "イカ"]],
  ["🐙", ["たこ", "タコ"]],
  ["🍖", ["肉", "豚", "牛", "鶏", "手羽", "ベーコン", "ウインナー", "ソーセージ"]],
];
const EGG_WORDS = ["たまご", "卵", "玉子"]; // レシピ名だけで判定する(つなぎの卵で、卵の絵にならないように)

function recipeIcon(recipe) {
  const dish = DISH_ICONS.find(([, words]) => words.some((word) => recipe.name.includes(word)));
  if (dish) return dish[0];
  const fallback = CATEGORY_ICONS[recipe.category] ?? "";
  if (recipe.category !== "主菜") return fallback;
  // 「牛乳」は、肉の「牛」に当たらないように外す
  const texts = [recipe.name, ...recipe.ingredients.map((i) => i.name)].map((t) => t.replace(/牛乳/g, ""));
  for (const [icon, words] of INGREDIENT_ICONS) {
    if (texts.some((text) => words.some((word) => text.includes(word)))) return icon;
  }
  return EGG_WORDS.some((word) => recipe.name.includes(word)) ? "🥚" : fallback;
}
const UNITS = ["g", "kg", "ml", "L", "小さじ", "大さじ", "カップ", "杯", "個", "本", "枚", "かけ", "ブロック", "箱", "袋", "パック", "缶", "丁", "束", "少々", "適量"];
const UNITS_WITHOUT_QUANTITY = ["少々", "適量"];
const MAX_ROWS = 50;

const app = document.getElementById("app");
const alertBox = document.getElementById("alert");
const offlineCheck = document.getElementById("proto-offline");

// 一覧の検索と絞り込みは、他の画面から戻っても保つ
const filters = { query: "", category: "", favoriteOnly: false };

// ---------- 見本データ ----------

function sampleData() {
  const item = (name, quantity = null, unit = null, grams = null) => ({ name, quantity, unit, grams });
  const recipe = (id, name, category, cookMinutes, servings, isFavorite, description, ingredients, steps) => ({
    id, name, category, cookMinutes, servings, isFavorite, description, ingredients, steps,
    createdAt: new Date(Date.UTC(2026, 11, id)).toISOString(),
  });
  return {
    nextId: 57,
    recipes: [
      ...extraRecipes(recipe, item),
      recipe(1, "卵とトマトの炒め物", "主菜", 15, 2, false, null,
        [item("卵", 3, "個", 150), item("トマト", 2, "個", 300), item("塩", null, "少々")],
        ["卵を溶いて、半熟に炒めて取り出す。", "トマトを炒め、卵を戻して味をととのえる。"]),
      recipe(2, "たまご焼き", "副菜", 10, 2, false, "お弁当の定番。",
        [item("たまご", 3, "個", 150), item("砂糖", 1, "大さじ", 9), item("サラダ油", null, "適量")],
        ["たまごと砂糖を混ぜる。", "数回に分けて流し、巻きながら焼く。"]),
      recipe(3, "豚汁", "汁物", 40, 4, false, null,
        [item("豚肉", 200, "g"), item("大根", 0.25, "本"), item("にんじん", 1, "本"), item("みそ", 3, "大さじ", 54)],
        ["具材を切る。", "豚肉と野菜を炒め、水を入れて煮る。", "みそを溶き入れる。"]),
      recipe(4, "ほうれん草のおひたし", "副菜", 10, 2, false, null,
        [item("ほうれん草", 200, "g"), item("しょうゆ", 1, "小さじ", 6), item("かつお節", null, "適量")],
        ["ほうれん草をゆでて、水にさらす。", "水気をしぼって切り、しょうゆとかつお節をかける。"]),
      recipe(5, "肉じゃが", "主菜", 30, 2, true, "よく作る定番の煮物。",
        [item("じゃがいも", 3, "個", 450), item("牛肉", 200, "g"), item("玉ねぎ", 1, "個", 200), item("しょうゆ", 2, "大さじ", 36), item("塩", null, "少々")],
        ["材料を切る。", "牛肉と野菜を炒める。", "調味料と水を入れて、煮る。"]),
    ],
  };
}

// 一覧や検索を試すための、見本のレシピ(番号 6〜56)。材料は [名前, 数量, 単位, 目安のg]。
function extraRecipes(recipe, item) {
  const m = (id, name, category, minutes, servings, favorite, description, ingredients, steps) =>
    recipe(id, name, category, minutes, servings, favorite, description, ingredients.map((a) => item(...a)), steps);
  return [
    m(6, "カレー", "主菜", 60, 2, false, "大きな具がゴロゴロと入った食べ応えのあるカレーです。",
      [["にんじん", 1, "本", 100], ["じゃがいも", 2, "個", 200], ["豚バラ肉", 100, "g"], ["たまねぎ", 1, "個", 200], ["にんにく", 2, "かけ"], ["米油", 1, "大さじ"], ["水", 500, "ml"], ["牛乳", 200, "ml"], ["カレールー", 0.5, "箱", 90]],
      ["野菜と豚バラ肉を切る。", "油で炒めて、水を入れて20分煮込む。", "牛乳を足して10分煮て、ルーを溶かす。"]),
    m(7, "鶏の照り焼き", "主菜", 20, 2, true, null,
      [["鶏もも肉", 1, "枚", 300], ["しょうゆ", 2, "大さじ", 36], ["みりん", 2, "大さじ", 36], ["砂糖", 1, "小さじ", 3], ["サラダ油", null, "適量"]],
      ["鶏肉の皮を下にして焼く。", "裏返して火を通し、調味料を加えて煮からめる。"]),
    m(8, "豚の生姜焼き", "主菜", 15, 2, false, null,
      [["豚ロース薄切り肉", 200, "g"], ["しょうが", 1, "かけ", 15], ["しょうゆ", 1.5, "大さじ", 27], ["みりん", 1, "大さじ", 18], ["玉ねぎ", 0.5, "個", 100]],
      ["調味料としょうがを混ぜる。", "肉と玉ねぎを炒め、たれを加える。"]),
    m(9, "鮭の塩焼き", "主菜", 15, 2, false, null,
      [["生鮭", 2, "枚", 200], ["塩", null, "少々"], ["大根おろし", null, "適量"]],
      ["鮭に塩をふって10分おく。", "グリルで焼き、大根おろしを添える。"]),
    m(10, "ハンバーグ", "主菜", 35, 2, true, null,
      [["合いびき肉", 300, "g"], ["玉ねぎ", 0.5, "個", 100], ["パン粉", 0.5, "カップ", 25], ["牛乳", 3, "大さじ", 45], ["たまご", 1, "個", 50], ["塩", null, "少々"]],
      ["玉ねぎを炒めて冷ます。", "材料をすべて混ぜて、形を作る。", "両面を焼き、ふたをして蒸し焼きにする。"]),
    m(11, "麻婆豆腐", "主菜", 20, 2, false, null,
      [["豆腐", 1, "丁", 300], ["豚ひき肉", 100, "g"], ["長ねぎ", 0.5, "本", 50], ["にんにく", 1, "かけ"], ["しょうが", 1, "かけ"], ["豆板醤", 1, "小さじ", 6]],
      ["香味野菜とひき肉を炒める。", "水と調味料、豆腐を加えて煮て、とろみをつける。"]),
    m(12, "鶏のから揚げ", "主菜", 30, 2, false, null,
      [["鶏もも肉", 1, "枚", 300], ["しょうゆ", 1, "大さじ", 18], ["酒", 1, "大さじ", 15], ["にんにく", 1, "かけ"], ["片栗粉", 3, "大さじ", 27], ["揚げ油", null, "適量"]],
      ["鶏肉を切って、調味料に15分つける。", "片栗粉をまぶし、油で揚げる。"]),
    m(13, "さばのみそ煮", "主菜", 25, 2, false, null,
      [["さば", 2, "枚", 200], ["みそ", 2, "大さじ", 36], ["砂糖", 2, "大さじ", 18], ["しょうが", 1, "かけ"], ["水", 100, "ml"]],
      ["煮汁を沸かし、さばを入れる。", "落としぶたをして、10分煮る。"]),
    m(14, "エビチリ", "主菜", 25, 2, false, null,
      [["えび", 200, "g"], ["長ねぎ", 0.5, "本", 50], ["ケチャップ", 3, "大さじ", 45], ["豆板醤", 0.5, "小さじ", 3], ["片栗粉", 1, "小さじ", 3]],
      ["えびの下ごしらえをして、炒める。", "調味料を加えて煮立て、とろみをつける。"]),
    m(15, "餃子", "主菜", 50, 4, false, null,
      [["豚ひき肉", 200, "g"], ["キャベツ", 3, "枚", 150], ["にら", 1, "束", 100], ["餃子の皮", 1, "袋"], ["にんにく", 1, "かけ"]],
      ["野菜を刻み、ひき肉とよく混ぜる。", "皮で包む。", "焼き色をつけ、水を入れて蒸し焼きにする。"]),
    m(16, "チキン南蛮", "主菜", 40, 2, false, null,
      [["鶏むね肉", 1, "枚", 300], ["たまご", 1, "個", 50], ["酢", 3, "大さじ", 45], ["砂糖", 3, "大さじ", 27], ["しょうゆ", 3, "大さじ", 54]],
      ["鶏肉に衣をつけて揚げる。", "甘酢だれにからめて、切り分ける。"]),
    m(17, "ぶりの照り焼き", "主菜", 20, 2, false, null,
      [["ぶり", 2, "枚", 200], ["しょうゆ", 2, "大さじ", 36], ["みりん", 2, "大さじ", 36], ["酒", 1, "大さじ", 15]],
      ["ぶりの水気をふく。", "両面を焼き、調味料を加えて煮つめる。"]),
    m(18, "ロールキャベツ", "主菜", 60, 4, false, null,
      [["キャベツ", 8, "枚", 400], ["合いびき肉", 300, "g"], ["玉ねぎ", 1, "個", 200], ["コンソメ", 2, "個", 10], ["水", 600, "ml"]],
      ["キャベツをゆでる。", "肉だねを包み、鍋に並べる。", "スープを入れて、30分煮込む。"]),
    m(19, "豚の角煮", "主菜", 120, 4, false, null,
      [["豚バラブロック肉", 600, "g"], ["しょうが", 1, "かけ"], ["しょうゆ", 4, "大さじ", 72], ["砂糖", 3, "大さじ", 27], ["酒", 100, "ml"]],
      ["肉を焼いて、下ゆでする。", "調味料と一緒に、弱火で1時間以上煮る。"]),
    m(20, "青椒肉絲", "主菜", 20, 2, false, null,
      [["牛肉", 150, "g"], ["ピーマン", 4, "個", 120], ["たけのこ水煮", 1, "袋", 100], ["オイスターソース", 1, "大さじ", 18]],
      ["材料を細切りにする。", "牛肉と野菜を炒め、調味料で味をつける。"]),
    m(21, "白身魚のムニエル", "主菜", 20, 2, false, null,
      [["白身魚", 2, "枚", 200], ["小麦粉", 2, "大さじ", 18], ["バター", 1, "かけ", 10], ["塩", null, "少々"], ["レモン", 0.5, "個", 50]],
      ["魚に塩をふり、小麦粉をまぶす。", "バターで両面を焼き、レモンを添える。"]),
    m(22, "筑前煮", "主菜", 50, 4, true, "お正月にもよく作る、具だくさんの煮物です。",
      [["鶏もも肉", 1, "枚", 300], ["ごぼう", 1, "本", 150], ["れんこん", 1, "本", 150], ["にんじん", 1, "本", 100], ["干ししいたけ", 4, "個"], ["しょうゆ", 3, "大さじ", 54]],
      ["具を乱切りにする。", "鶏肉と野菜を炒める。", "だしと調味料で、20分煮る。"]),
    m(23, "手羽元と大根の煮物", "主菜", 45, 3, false, null,
      [["手羽元", 8, "本", 400], ["大根", 0.5, "本", 400], ["しょうゆ", 3, "大さじ", 54], ["砂糖", 1, "大さじ", 9], ["水", 400, "ml"]],
      ["手羽元と大根を炒める。", "水と調味料を加えて、30分煮る。"]),
    m(24, "きんぴらごぼう", "副菜", 20, 3, false, null,
      [["ごぼう", 1, "本", 150], ["にんじん", 0.5, "本", 50], ["しょうゆ", 1, "大さじ", 18], ["砂糖", 1, "大さじ", 9], ["ごま油", 1, "小さじ", 4]],
      ["ごぼうとにんじんを細切りにする。", "ごま油で炒め、調味料を加えて汁気を飛ばす。"]),
    m(25, "ひじきの煮物", "副菜", 30, 4, false, null,
      [["芽ひじき", 20, "g"], ["にんじん", 0.5, "本", 50], ["油揚げ", 1, "枚", 30], ["しょうゆ", 2, "大さじ", 36], ["砂糖", 1, "大さじ", 9]],
      ["ひじきを水でもどす。", "具を炒め、調味料と水を加えて10分煮る。"]),
    m(26, "切り干し大根の煮物", "副菜", 25, 4, false, null,
      [["切り干し大根", 40, "g"], ["にんじん", 0.5, "本", 50], ["油揚げ", 1, "枚", 30], ["しょうゆ", 1.5, "大さじ", 27]],
      ["切り干し大根を、水でもどす。", "具と調味料を入れて、汁気が減るまで煮る。"]),
    m(27, "冷奴", "副菜", 5, 2, false, null,
      [["豆腐", 1, "丁", 300], ["かつお節", 1, "パック", 3], ["小ねぎ", 1, "束", 20], ["しょうゆ", null, "適量"]],
      ["豆腐の水を切って、器に盛る。", "薬味をのせて、しょうゆをかける。"]),
    m(28, "ポテトサラダ", "副菜", 30, 4, false, null,
      [["じゃがいも", 3, "個", 450], ["きゅうり", 1, "本", 100], ["ハム", 4, "枚", 40], ["マヨネーズ", 4, "大さじ", 48], ["塩", null, "少々"]],
      ["じゃがいもをゆでてつぶす。", "具とマヨネーズを混ぜる。"]),
    m(29, "かぼちゃの煮物", "副菜", 25, 3, false, null,
      [["かぼちゃ", 0.25, "個", 300], ["砂糖", 1, "大さじ", 9], ["しょうゆ", 1, "大さじ", 18], ["水", 150, "ml"]],
      ["かぼちゃを一口大に切る。", "調味料と水で、10分煮る。"]),
    m(30, "だし巻き卵", "副菜", 15, 2, true, null,
      [["たまご", 3, "個", 150], ["だし", 50, "ml"], ["しょうゆ", 1, "小さじ", 6], ["砂糖", 1, "小さじ", 3]],
      ["材料を混ぜる。", "油をなじませた焼き器で、数回に分けて巻く。"]),
    m(31, "きゅうりの酢の物", "副菜", 10, 2, false, null,
      [["きゅうり", 2, "本", 200], ["わかめ", 10, "g"], ["酢", 2, "大さじ", 30], ["砂糖", 1, "大さじ", 9], ["塩", null, "少々"]],
      ["きゅうりを薄切りにして、塩もみする。", "わかめと調味料をあえる。"]),
    m(32, "小松菜のごまあえ", "副菜", 10, 2, false, null,
      [["小松菜", 1, "束", 200], ["すりごま", 2, "大さじ", 12], ["しょうゆ", 1, "小さじ", 6], ["砂糖", 1, "小さじ", 3]],
      ["小松菜をゆでて、水気をしぼる。", "調味料とあえる。"]),
    m(33, "なすの揚げびたし", "副菜", 25, 3, false, null,
      [["なす", 3, "本", 240], ["めんつゆ", 100, "ml"], ["水", 100, "ml"], ["揚げ油", null, "適量"]],
      ["なすを切って、油で揚げる。", "温めた煮汁につける。"]),
    m(34, "コールスロー", "副菜", 10, 3, false, null,
      [["キャベツ", 3, "枚", 150], ["にんじん", 0.5, "本", 50], ["マヨネーズ", 2, "大さじ", 24], ["酢", 1, "小さじ", 5], ["塩", null, "少々"]],
      ["野菜を細切りにして、塩もみする。", "調味料とあえる。"]),
    m(35, "トマトのマリネ", "副菜", 10, 2, false, null,
      [["トマト", 2, "個", 300], ["玉ねぎ", 0.25, "個", 50], ["オリーブオイル", 2, "大さじ", 24], ["酢", 1, "大さじ", 15], ["塩", null, "少々"]],
      ["トマトと玉ねぎを切る。", "調味料とあえて、冷やす。"]),
    m(36, "豆腐とわかめのみそ汁", "汁物", 10, 2, false, null,
      [["豆腐", 0.5, "丁", 150], ["わかめ", 5, "g"], ["だし", 400, "ml"], ["みそ", 2, "大さじ", 36]],
      ["だしを沸かして、豆腐とわかめを入れる。", "みそを溶き入れる。"]),
    m(37, "かきたま汁", "汁物", 10, 2, false, null,
      [["たまご", 2, "個", 100], ["だし", 400, "ml"], ["しょうゆ", 1, "小さじ", 6], ["片栗粉", 1, "大さじ", 9]],
      ["だしを沸かして、調味料を入れる。", "水溶き片栗粉でとろみをつけ、溶き卵を流す。"]),
    m(38, "コーンスープ", "汁物", 15, 2, false, null,
      [["クリームコーン", 1, "缶", 190], ["牛乳", 200, "ml"], ["コンソメ", 1, "個", 5], ["塩", null, "少々"]],
      ["鍋にすべてを入れて、温める。", "沸騰する前に火を止める。"]),
    m(39, "けんちん汁", "汁物", 30, 4, false, null,
      [["大根", 0.25, "本", 200], ["にんじん", 0.5, "本", 50], ["ごぼう", 0.5, "本", 75], ["豆腐", 0.5, "丁", 150], ["だし", 800, "ml"], ["しょうゆ", 2, "大さじ", 36]],
      ["野菜を切って、炒める。", "だしと豆腐を加えて煮て、しょうゆで味をつける。"]),
    m(40, "トマトスープ", "汁物", 20, 2, false, null,
      [["トマト缶", 1, "缶", 400], ["玉ねぎ", 0.5, "個", 100], ["コンソメ", 1, "個", 5], ["水", 200, "ml"]],
      ["玉ねぎを炒める。", "トマト缶と水を入れて、10分煮る。"]),
    m(41, "クラムチャウダー", "汁物", 30, 3, false, null,
      [["あさり水煮", 1, "缶", 130], ["じゃがいも", 1, "個", 150], ["玉ねぎ", 0.5, "個", 100], ["牛乳", 300, "ml"], ["バター", 1, "かけ", 10]],
      ["野菜をバターで炒める。", "水と缶詰を入れて煮て、牛乳を加える。"]),
    m(42, "親子丼", "主食", 20, 2, false, null,
      [["鶏もも肉", 1, "枚", 300], ["玉ねぎ", 1, "個", 200], ["たまご", 3, "個", 150], ["めんつゆ", 100, "ml"], ["ごはん", 2, "杯", 300]],
      ["鶏肉と玉ねぎを、めんつゆで煮る。", "溶き卵を回し入れ、ごはんにのせる。"]),
    m(43, "牛丼", "主食", 20, 2, false, null,
      [["牛薄切り肉", 200, "g"], ["玉ねぎ", 1, "個", 200], ["しょうゆ", 2, "大さじ", 36], ["みりん", 2, "大さじ", 36], ["ごはん", 2, "杯", 300]],
      ["玉ねぎと牛肉を、調味料で煮る。", "ごはんにのせる。"]),
    m(44, "チャーハン", "主食", 15, 2, false, null,
      [["ごはん", 2, "杯", 300], ["たまご", 2, "個", 100], ["長ねぎ", 0.5, "本", 50], ["ハム", 3, "枚", 30], ["しょうゆ", 1, "小さじ", 6]],
      ["卵を炒め、ごはんを加えてほぐす。", "具と調味料を入れて、炒める。"]),
    m(45, "ナポリタン", "主食", 20, 2, true, null,
      [["スパゲッティ", 200, "g"], ["ウインナー", 4, "本", 80], ["ピーマン", 2, "個", 60], ["玉ねぎ", 0.5, "個", 100], ["ケチャップ", 6, "大さじ", 90]],
      ["麺をゆでる。", "具を炒め、麺とケチャップを加えて炒める。"]),
    m(46, "ミートソーススパゲッティ", "主食", 40, 3, false, null,
      [["スパゲッティ", 300, "g"], ["合いびき肉", 200, "g"], ["トマト缶", 1, "缶", 400], ["玉ねぎ", 1, "個", 200], ["にんにく", 1, "かけ"]],
      ["香味野菜とひき肉を炒める。", "トマト缶を加えて、20分煮込む。", "ゆでた麺にかける。"]),
    m(47, "焼きそば", "主食", 15, 2, false, null,
      [["焼きそば麺", 2, "袋", 300], ["豚こま切れ肉", 100, "g"], ["キャベツ", 3, "枚", 150], ["もやし", 1, "袋", 200], ["ソース", 3, "大さじ", 54]],
      ["肉と野菜を炒める。", "麺を加えて、ソースで味をつける。"]),
    m(48, "鮭のおにぎり", "主食", 15, 2, false, null,
      [["ごはん", 2, "杯", 300], ["塩鮭", 1, "枚", 80], ["のり", 2, "枚"], ["塩", null, "少々"]],
      ["鮭を焼いて、ほぐす。", "ごはんに具を入れて、握る。"]),
    m(49, "オムライス", "主食", 30, 2, false, null,
      [["ごはん", 2, "杯", 300], ["鶏肉", 100, "g"], ["玉ねぎ", 0.5, "個", 100], ["たまご", 4, "個", 200], ["ケチャップ", 4, "大さじ", 60]],
      ["具とごはんを、ケチャップで炒める。", "薄焼き卵を作って、包む。"]),
    m(50, "プリン", "デザート", 60, 4, false, null,
      [["たまご", 3, "個", 150], ["牛乳", 400, "ml"], ["砂糖", 5, "大さじ", 45]],
      ["材料を混ぜて、こす。", "器に入れて、弱火で15分蒸す。", "冷蔵庫で冷やす。"]),
    m(51, "ホットケーキ", "デザート", 20, 2, true, null,
      [["ホットケーキミックス", 1, "袋", 150], ["たまご", 1, "個", 50], ["牛乳", 100, "ml"], ["バター", 1, "かけ", 10]],
      ["材料を混ぜる。", "弱火で、両面を焼く。"]),
    m(52, "フルーツヨーグルト", "デザート", 5, 2, false, null,
      [["ヨーグルト", 1, "パック", 400], ["バナナ", 1, "本", 100], ["キウイ", 1, "個", 80], ["はちみつ", 1, "大さじ", 21]],
      ["果物を切る。", "ヨーグルトに混ぜて、はちみつをかける。"]),
    m(53, "白玉団子", "デザート", 20, 3, false, null,
      [["白玉粉", 100, "g"], ["水", 90, "ml"], ["きなこ", 2, "大さじ", 12], ["砂糖", 1, "大さじ", 9]],
      ["白玉粉と水をこねる。", "丸めてゆで、冷水にとる。", "きなこと砂糖をかける。"]),
    m(54, "焼きりんご", "デザート", 40, 2, false, null,
      [["りんご", 2, "個", 500], ["バター", 1, "かけ", 10], ["砂糖", 2, "大さじ", 18], ["シナモン", null, "少々"]],
      ["りんごの芯をくり抜く。", "バターと砂糖を入れて、180度で30分焼く。"]),
    m(55, "自家製ドレッシング", "その他", 5, 4, false, null,
      [["サラダ油", 3, "大さじ", 36], ["酢", 2, "大さじ", 30], ["しょうゆ", 1, "大さじ", 18], ["砂糖", 1, "小さじ", 3]],
      ["材料を、容器に入れてよく混ぜる。"]),
    m(56, "きゅうりのピクルス", "その他", 15, 4, false, null,
      [["きゅうり", 3, "本", 300], ["酢", 100, "ml"], ["砂糖", 3, "大さじ", 27], ["塩", 1, "小さじ", 6], ["水", 100, "ml"]],
      ["きゅうりを切る。", "調味料を温めて、きゅうりにかけ、冷やす。"]),
  ];
}

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.recipes)) return saved;
  } catch (error) {
    console.warn("保存データを読めないため、見本データを使います", error);
  }
  return sampleData();
}

let data = loadData();

// 保存できたら true。「接続エラーを再現する」のときは、保存せずに false。
function commit(change) {
  if (offlineCheck.checked) return false;
  const next = JSON.parse(JSON.stringify(data));
  change(next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    console.error(error);
    return false;
  }
  data = next;
  return true;
}

// ---------- 部品 ----------

// 要素を作る。文字は textContent 相当で入るため、HTML として解釈されない。
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== false));
  return node;
}

// ---------- アニメーション(GSAP) ----------
// GSAP が読み込めないとき、または OS で「動きを減らす」が選ばれているときは、動かさない。
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const canAnimate = () => Boolean(window.gsap) && !reducedMotion.matches;

let enterNext = true; // 次に表示する画面を、ふわっと出す(画面を移ったときだけ)

function show(...children) {
  app.replaceChildren(...children);
  if (enterNext && canAnimate()) {
    gsap.fromTo(app, { opacity: 0, y: 8 },
      { opacity: 1, y: 0, duration: 0.28, ease: "power2.out", clearProps: "opacity,transform" });
  }
  enterNext = false;
}

function showAlert(message) {
  alertBox.textContent = message;
  alertBox.hidden = !message;
  if (!message) return;
  window.scrollTo(0, 0);
  if (canAnimate()) {
    gsap.fromTo(alertBox, { y: -24, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.3, ease: "power2.out", clearProps: "opacity,transform" });
  }
}

function ask(message, onYes) {
  let closing = false;
  const close = (after) => {
    if (closing) return;
    closing = true;
    const finish = () => { dialog.close(); if (after) after(); };
    if (canAnimate()) gsap.to(dialog, { opacity: 0, y: -8, duration: 0.15, ease: "power1.in", onComplete: finish });
    else finish();
  };
  const dialog = h("dialog", {},
    h("p", { textContent: message }),
    h("div", { className: "actions" },
      h("button", { type: "button", textContent: "はい", onclick: () => close(onYes) }),
      h("button", { type: "button", textContent: "いいえ", autofocus: true, onclick: () => close() })));
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  if (canAnimate()) gsap.fromTo(dialog, { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.2, ease: "power2.out" });
}

// しおりの形(Lucide の「bookmark」。Copyright (c) 2026 Lucide Icons and Contributors、ISC ライセンス。prototype/README.md を参照)。
// 登録済みは塗りつぶし、未登録は線だけ。
function bookmarkIcon(filled) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24", width: "22", height: "22", "aria-hidden": "true",
    fill: "currentColor", stroke: "currentColor",
    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round",
  })) svg.setAttribute(key, value);
  // 塗りの濃さで、登録済み(1)と未登録(0)を表す。濃さなら、色を徐々に変えられる。
  svg.style.fillOpacity = filled ? "1" : "0";
  if (canAnimate()) svg.style.transition = "fill-opacity 0.5s ease";
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z");
  svg.append(path);
  return svg;
}

let toggled = null; // しおりを切り替えた直後の1回だけ、塗りを0.5秒かけて徐々に変える

function starButton(recipe, onChanged) {
  const label = recipe.isFavorite ? "お気に入りを解除" : "お気に入りに登録";
  const icon = bookmarkIcon(recipe.isFavorite);
  if (toggled && toggled.id === recipe.id) {
    const { from } = toggled;
    toggled = null;
    if (canAnimate()) {
      icon.style.fillOpacity = from ? "1" : "0"; // 切り替え前の見た目から始める
      requestAnimationFrame(() => requestAnimationFrame(() => {
        icon.style.fillOpacity = recipe.isFavorite ? "1" : "0";
      }));
    }
  }
  return h("button", {
    type: "button",
    className: "star",
    title: label,
    "aria-label": `${recipe.name}: ${label}`,
    onclick: () => {
      showAlert("");
      const ok = commit((next) => {
        const target = next.recipes.find((r) => r.id === recipe.id);
        target.isFavorite = !target.isFavorite;
      });
      if (ok) {
        toggled = { id: recipe.id, from: recipe.isFavorite }; // recipe は切り替え前の値
        onChanged();
      } else {
        showAlert("操作できませんでした");
      }
    },
  }, icon);
}

// ---------- 検索 ----------

// MySQL の照合順序(utf8mb4_0900_as_ci)の近似。
// 1文字ずつ正規化するので、濁点つきの半角カナは一致しない(実際の DB と同じ)。
function normalize(text) {
  return Array.from(text, (char) => char.normalize("NFKC")).join("")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1));
}

function searchRecipes() {
  const words = filters.query.split(/\s+/).filter(Boolean).map(normalize);
  return data.recipes
    .filter((r) => !filters.category || r.category === filters.category)
    .filter((r) => !filters.favoriteOnly || r.isFavorite)
    .filter((r) => {
      const targets = [r.name, ...r.ingredients.map((i) => i.name)].map(normalize);
      return words.every((word) => targets.some((target) => target.includes(word)));
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
}

// ---------- S-01 一覧 ----------

function newLink() {
  return h("a", { className: "button primary", href: "#/recipes/new", textContent: "新規登録" });
}

function renderList() {
  const results = h("div");

  // 検索や絞り込みの結果は、行を順番にふわっと出す。しおりの切り替えでは出さない。
  const update = (animate = true) => {
    if (data.recipes.length === 0) {
      results.replaceChildren(h("div", { className: "state" },
        h("p", { textContent: "レシピがまだありません" }), newLink()));
      return;
    }
    const found = searchRecipes();
    if (found.length === 0) {
      results.replaceChildren(h("p", { className: "state", textContent: "条件に合うレシピはありません" }));
      return;
    }
    results.replaceChildren(h("ul", { className: "recipe-list" }, ...found.map((recipe) =>
      h("li", { className: "recipe-row" },
        starButton(recipe, () => update(false)),
        h("a", { className: "recipe-link", href: `#/recipes/detail?id=${recipe.id}` },
          h("span", {},
            h("span", { className: "cat-icon", textContent: recipeIcon(recipe), "aria-hidden": "true" }),
            recipe.name),
          h("span", { textContent: recipe.category }),
          h("span", { textContent: recipe.cookMinutes ? `${recipe.cookMinutes}分` : "" }))))));
    if (animate && canAnimate()) {
      gsap.from(results.querySelectorAll(".recipe-row"), {
        opacity: 0, y: 10, duration: 0.3, ease: "power2.out", clearProps: "opacity,transform",
        stagger: { amount: Math.min(0.5, found.length * 0.03) },
      });
    }
  };

  const searchInput = h("input", {
    type: "search", value: filters.query, maxLength: 100,
    placeholder: "レシピ名・材料名で検索", "aria-label": "レシピ名・材料名で検索",
  });

  const category = h("select", {
    onchange: (event) => { filters.category = event.target.value; update(); },
  }, h("option", { value: "", textContent: "すべて" }),
    ...CATEGORIES.map((name) => h("option", { value: name, textContent: withIcon(name) })));
  category.value = filters.category;

  show(
    h("div", { className: "page-head" }, h("h1", { textContent: "レシピ管理" }), newLink()),
    h("form", {
      className: "search",
      onsubmit: (event) => { event.preventDefault(); filters.query = searchInput.value; update(); },
    }, searchInput, h("button", { type: "submit", textContent: "検索" })),
    h("div", { className: "filters" },
      h("label", {}, "カテゴリ ", category),
      h("label", {},
        h("input", {
          type: "checkbox", checked: filters.favoriteOnly,
          onchange: (event) => { filters.favoriteOnly = event.target.checked; update(); },
        }), " お気に入りのみ")),
    results);
  update();
}

// ---------- S-02 詳細 ----------

function ingredientText(item) {
  const parts = [item.name];
  if (item.quantity !== null) parts.push(`${item.quantity} ${item.unit}`);
  else if (item.unit) parts.push(item.unit);
  if (item.grams !== null) parts.push(`(約${item.grams}g)`);
  return parts.join("  ");
}

function renderDetail(recipe) {
  const meta = [
    recipe.category,
    recipe.cookMinutes ? `${recipe.cookMinutes}分` : null,
    recipe.servings ? `${recipe.servings}人分` : null,
  ].filter(Boolean).join(" / ");

  const remove = () => ask("このレシピを削除しますか?", () => {
    showAlert("");
    const ok = commit((next) => { next.recipes = next.recipes.filter((r) => r.id !== recipe.id); });
    if (ok) location.hash = "#/";
    else showAlert("操作できませんでした");
  });

  show(
    h("div", { className: "page-head" },
      h("a", { href: "#/", textContent: "← 一覧へ戻る" }),
      h("div", { className: "actions" },
        h("a", { className: "button", href: `#/recipes/edit?id=${recipe.id}`, textContent: "編集" }),
        h("button", { type: "button", className: "danger", textContent: "削除", onclick: remove }))),
    h("article", { className: "card" },
      h("div", { className: "page-head" },
        h("h1", {},
          h("span", { className: "cat-icon", textContent: recipeIcon(recipe), "aria-hidden": "true" }),
          recipe.name),
        starButton(recipe, route)),
      h("p", { className: "meta", textContent: meta }),
      recipe.description ? h("p", { className: "description", textContent: recipe.description }) : null,
      h("div", { className: "columns" },
        h("section", {}, h("h2", { textContent: "材料" }),
          h("ul", {}, ...recipe.ingredients.map((i) => h("li", { textContent: ingredientText(i) })))),
        h("section", {}, h("h2", { textContent: "手順" }),
          h("ol", {}, ...recipe.steps.map((body) => h("li", { textContent: body })))))));
}

// ---------- S-03 登録 / S-04 編集 ----------

const length = (text) => Array.from(text).length;

// 空なら null。範囲や小数の桁が合わなければ undefined。
function parseNumber(text, { min, max, decimals }) {
  const value = text.trim();
  if (value === "") return null;
  const pattern = decimals ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  const number = Number(value);
  return pattern.test(value) && number >= min && number <= max ? number : undefined;
}

function validate(input) {
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });
  const text = (field, value, max, label, required) => {
    const trimmed = value.trim();
    if (required && !trimmed) fail(field, `${label}を入力してください`);
    else if (length(trimmed) > max) fail(field, `${label}は${max}文字までです`);
    return trimmed || null;
  };
  const number = (field, value, rule, message) => {
    const parsed = parseNumber(value, rule);
    if (parsed === undefined) fail(field, message);
    return parsed ?? null;
  };

  const recipe = {
    name: text("name", input.name, 100, "レシピ名", true),
    category: input.category,
    description: text("description", input.description, 1000, "説明", false),
    cookMinutes: number("cookMinutes", input.cookMinutes, { min: 1, max: 1440 }, "調理時間は1〜1440の整数で入力してください"),
    servings: number("servings", input.servings, { min: 1, max: 100 }, "人数は1〜100の整数で入力してください"),
    ingredients: input.ingredients.map((row, index) => {
      const key = `ingredients.${index}`;
      const item = {
        name: text(`${key}.name`, row.name, 100, "材料名", true),
        quantity: number(`${key}.quantity`, row.quantity, { min: 0.01, max: 99999.99, decimals: 2 },
          "数量は0より大きく99999.99まで(小数は2桁まで)です"),
        unit: row.unit || null,
        grams: number(`${key}.grams`, row.grams, { min: 0.1, max: 999999.9, decimals: 1 },
          "目安は0より大きく999999.9まで(小数は1桁まで)です"),
      };
      const hasQuantity = row.quantity.trim() !== "";
      if (UNITS_WITHOUT_QUANTITY.includes(item.unit)) {
        if (hasQuantity) fail(`${key}.quantity`, "数量は空にしてください");
      } else if (hasQuantity && !item.unit) {
        fail(`${key}.unit`, "単位を選んでください");
      } else if (!hasQuantity && item.unit) {
        fail(`${key}.quantity`, "数量を入力してください");
      }
      return item;
    }),
    steps: input.steps.map((body, index) => text(`steps.${index}`, body, 500, "手順", true)),
  };
  if (!recipe.category) fail("category", "カテゴリを選んでください");
  return { recipe, errors };
}

const errorBox = (field) => h("p", { className: "error", "data-field": field, hidden: true });

// 行の追加・挿入・入れ替え・削除(材料と手順で共通)
function rowList(createRow, initialValues, addLabel) {
  const list = h("div");
  const add = h("button", { type: "button", textContent: addLabel });

  const refresh = () => {
    const rows = [...list.children];
    rows.forEach((row, index) => {
      row.querySelector(".up").disabled = index === 0;
      row.querySelector(".down").disabled = index === rows.length - 1;
      row.querySelector(".insert").disabled = rows.length >= MAX_ROWS;
      row.querySelector(".remove").disabled = rows.length === 1;
      row.renumber(index);
    });
    add.disabled = rows.length >= MAX_ROWS;
  };

  // 入れ替えた行を、薄い色で一瞬光らせて、どこへ動いたかを分かりやすくする
  const highlight = (row) => {
    if (!canAnimate()) return;
    gsap.fromTo(row, { backgroundColor: "#f7e9e1" },
      { backgroundColor: "rgba(247, 233, 225, 0)", duration: 0.6, ease: "power1.out", clearProps: "backgroundColor" });
  };

  const move = (row, target, clicked, other) => {
    list.insertBefore(...target);
    refresh();
    highlight(row);
    // 先頭や末尾に着いて押せなくなったら、反対向きのボタンへフォーカスを移す
    const button = row.querySelector(clicked);
    (button.disabled ? row.querySelector(other) : button).focus();
  };

  const wire = (row) => {
    row.querySelector(".up").addEventListener("click", () => {
      const previous = row.previousElementSibling;
      if (previous) move(row, [row, previous], ".up", ".down");
    });
    row.querySelector(".down").addEventListener("click", () => {
      const next = row.nextElementSibling;
      if (next) move(row, [next, row], ".down", ".up");
    });
    row.querySelector(".insert").addEventListener("click", () => {
      if (list.children.length >= MAX_ROWS) return;
      place(undefined, row.nextElementSibling, true).querySelector("input, textarea").focus();
    });
    row.querySelector(".remove").addEventListener("click", () => {
      if (row.dataset.removing) return; // 消えている途中は、もう一度押せない
      row.dataset.removing = "true";
      const finish = () => { row.remove(); refresh(); };
      if (canAnimate()) {
        gsap.to(row, { height: 0, opacity: 0, overflow: "hidden", duration: 0.2, ease: "power1.in", onComplete: finish });
      } else {
        finish();
      }
    });
  };

  // before の行の前に入れる(null なら末尾)
  const place = (value, before = null, animate = false) => {
    const row = createRow(value);
    wire(row);
    list.insertBefore(row, before);
    refresh();
    if (animate && canAnimate()) {
      gsap.from(row, { height: 0, opacity: 0, overflow: "hidden", duration: 0.25, ease: "power2.out", clearProps: "height,opacity,overflow" });
    }
    return row;
  };

  add.addEventListener("click", () => place(undefined, null, true).querySelector("input, textarea").focus());
  (initialValues.length ? initialValues : [undefined]).forEach((value) => place(value));
  return { list, add };
}

// 各行の右に付ける、[↑][↓][＋][×]
function rowTools() {
  const tool = (className, label, description) =>
    h("button", { type: "button", className, textContent: label, title: description, "aria-label": description });
  return h("div", { className: "row-tools" },
    tool("up", "↑", "この行を1つ上へ"),
    tool("down", "↓", "この行を1つ下へ"),
    tool("insert", "＋", "この行の下に、行を入れる"),
    tool("remove", "×", "この行を削除"));
}

function ingredientRow(value = {}) {
  const name = h("input", { type: "text", value: value.name ?? "", "aria-label": "材料名" });
  const quantity = h("input", { type: "text", inputMode: "decimal", value: value.quantity ?? "", "aria-label": "数量" });
  const unit = h("select", { "aria-label": "単位" },
    h("option", { value: "", textContent: "単位" }),
    ...UNITS.map((u) => h("option", { value: u, textContent: u })));
  unit.value = value.unit ?? "";
  const grams = h("input", { type: "text", inputMode: "decimal", value: value.grams ?? "", "aria-label": "目安(g)" });

  const lockQuantity = () => {
    quantity.disabled = UNITS_WITHOUT_QUANTITY.includes(unit.value);
    if (quantity.disabled) quantity.value = "";
  };
  unit.addEventListener("change", lockQuantity);
  lockQuantity();

  const errors = ["name", "quantity", "unit", "grams"].map(() => errorBox(""));
  const row = h("div", { className: "ingredient-row" },
    name, quantity, unit, grams, rowTools(),
    h("div", { className: "row-errors" }, ...errors));
  row.renumber = (index) => {
    ["name", "quantity", "unit", "grams"].forEach((key, i) => {
      errors[i].dataset.field = `ingredients.${index}.${key}`;
    });
  };
  row.values = () => ({ name: name.value, quantity: quantity.value, unit: unit.value, grams: grams.value });
  return row;
}

function stepRow(value = "") {
  const number = h("span");
  const body = h("textarea", { rows: 2, value, "aria-label": "手順" });
  const error = errorBox("");
  const row = h("div", { className: "step-row" },
    number, h("div", {}, body, error), rowTools());
  row.renumber = (index) => {
    number.textContent = `${index + 1}.`;
    error.dataset.field = `steps.${index}`;
  };
  row.values = () => body.value;
  return row;
}

function field(label, control, name, required) {
  return h("label", { className: "field" },
    h("span", { className: "label" }, label, required ? h("span", { className: "required", textContent: "必須" }) : null),
    control,
    errorBox(name));
}

function renderForm(recipe) {
  const isEdit = Boolean(recipe);
  const backTo = isEdit ? `#/recipes/detail?id=${recipe.id}` : "#/";

  const name = h("input", { type: "text", value: recipe?.name ?? "" });
  const category = h("select", {},
    h("option", { value: "", textContent: "選んでください" }),
    ...CATEGORIES.map((c) => h("option", { value: c, textContent: withIcon(c) })));
  category.value = recipe?.category ?? "";
  const description = h("textarea", { rows: 3, value: recipe?.description ?? "" });
  const cookMinutes = h("input", { type: "text", inputMode: "numeric", value: recipe?.cookMinutes ?? "" });
  const servings = h("input", { type: "text", inputMode: "numeric", value: recipe?.servings ?? "" });
  const ingredients = rowList(ingredientRow, recipe?.ingredients ?? [], "+ 材料を追加");
  const steps = rowList(stepRow, recipe?.steps ?? [], "+ 手順を追加");
  const save = h("button", { type: "submit", className: "primary", textContent: "保存" });

  const submit = (event) => {
    event.preventDefault();
    showAlert("");
    const { recipe: input, errors } = validate({
      name: name.value,
      category: category.value,
      description: description.value,
      cookMinutes: cookMinutes.value,
      servings: servings.value,
      ingredients: [...ingredients.list.children].map((row) => row.values()),
      steps: [...steps.list.children].map((row) => row.values()),
    });

    for (const box of form.querySelectorAll(".error")) {
      const messages = errors.filter((e) => e.field === box.dataset.field).map((e) => e.message);
      box.textContent = messages.join(" / ");
      box.hidden = messages.length === 0;
    }
    if (errors.length) {
      form.querySelector(".error:not([hidden])").scrollIntoView({ block: "center" });
      return;
    }

    save.disabled = true; // 二重の登録を防ぐ
    setTimeout(() => {
      if (!form.isConnected) return; // 待つ間に画面を移った
      let id = recipe?.id;
      const ok = commit((next) => {
        if (isEdit) {
          Object.assign(next.recipes.find((r) => r.id === id), input);
        } else {
          id = next.nextId++;
          next.recipes.push({ ...input, id, isFavorite: false, createdAt: new Date().toISOString() });
        }
      });
      if (ok) {
        location.hash = `#/recipes/detail?id=${id}`;
      } else {
        save.disabled = false;
        showAlert("保存できませんでした。一覧を確認してから、もう一度保存してください。");
      }
    }, 400);
  };

  const form = h("form", { className: "card", noValidate: true, onsubmit: submit },
    field("レシピ名", name, "name", true),
    field("カテゴリ", category, "category", true),
    field("説明", description, "description"),
    h("div", { className: "inline-fields" },
      field("調理時間(分)", cookMinutes, "cookMinutes"),
      field("人数(人分)", servings, "servings")),
    h("div", { className: "field" },
      h("span", { className: "label" }, "材料", h("span", { className: "required", textContent: "必須" })),
      h("div", { className: "ingredient-row ingredient-head" },
        h("span", { textContent: "材料名" }), h("span", { textContent: "数量" }),
        h("span", { textContent: "単位" }), h("span", { textContent: "目安(g)" })),
      ingredients.list, ingredients.add),
    h("div", { className: "field" },
      h("span", { className: "label" }, "手順", h("span", { className: "required", textContent: "必須" })),
      steps.list, steps.add),
    h("div", { className: "actions" },
      h("a", { className: "button", href: backTo, textContent: "キャンセル" }),
      save));

  show(h("div", { className: "page-head" },
    h("h1", { textContent: isEdit ? "レシピの編集" : "レシピの登録" })), form);
}

// ---------- 画面の切り替え ----------

function renderNotFound() {
  show(h("div", { className: "state" },
    h("p", { textContent: "レシピが見つかりません" }),
    h("a", { href: "#/", textContent: "一覧へ戻る" })));
}

function renderOffline() {
  show(h("div", { className: "state" },
    h("p", { textContent: "サーバーに接続できませんでした。時間をおいて、もう一度お試しください。" }),
    h("button", { type: "button", textContent: "再読み込み", onclick: route })));
}

function route() {
  showAlert("");
  const [path, query = ""] = location.hash.slice(1).split("?");

  if (path === "/recipes/new") return renderForm();
  if (offlineCheck.checked) return renderOffline();

  if (path === "/recipes/detail" || path === "/recipes/edit") {
    const id = new URLSearchParams(query).get("id");
    const recipe = data.recipes.find((r) => String(r.id) === id);
    if (!recipe) return renderNotFound();
    return path === "/recipes/detail" ? renderDetail(recipe) : renderForm(recipe);
  }
  return renderList();
}

// 画面を移るときは、いまの画面をすっと消してから、次の画面をふわっと出す
window.addEventListener("hashchange", () => {
  const go = () => { enterNext = true; route(); window.scrollTo(0, 0); };
  if (!canAnimate() || !app.firstChild) return go();
  gsap.killTweensOf(app);
  gsap.to(app, { opacity: 0, y: -6, duration: 0.12, ease: "power1.in", onComplete: go });
});

offlineCheck.addEventListener("change", () => {
  // 入力中の内容を消さないように、登録・編集の画面は描き直さない
  if (!app.querySelector("form.card")) route();
});

document.getElementById("proto-reset").addEventListener("click", () => {
  ask("入力した内容を消して、見本データに戻しますか?", () => {
    localStorage.removeItem(STORAGE_KEY);
    data = sampleData();
    Object.assign(filters, { query: "", category: "", favoriteOnly: false });
    if (location.hash && location.hash !== "#/") location.hash = "#/";
    else route();
  });
});

route();
