// README 用のスクリーンショットを撮る。`npm run screenshots` のときだけ動く(@screenshots)。
// 普通の `npm run e2e` では動かさない(画像が、勝手に上書きされないようにするため)。
//
// - 見本のデータは、架空のレシピ。テスト用の DB(recipe_test)に入れる。開発用のデータには触れない。
// - 画面の中身だけを撮るので、アドレスバーは写らない。
// - 動きの途中が写らないよう、「動きを減らす」設定で撮る。

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { CATEGORY, resetRecipes } from "./helpers";

const OUT = "../docs/images";

type Sample = {
  name: string;
  category: number;
  description: string;
  cookMinutes: number;
  servings: number;
  ingredients: { name: string; quantity: number | null; unit: string | null; grams?: number }[];
  steps: string[];
  favorite?: boolean;
};

const SAMPLES: Sample[] = [
  {
    name: "肉じゃが",
    category: CATEGORY.主菜,
    description: "ほくほくのじゃがいもと、甘辛い味付けの定番の煮物です。",
    cookMinutes: 40,
    servings: 4,
    favorite: true,
    ingredients: [
      { name: "牛肉(薄切り)", quantity: 200, unit: "g" },
      { name: "じゃがいも", quantity: 3, unit: "個", grams: 450 },
      { name: "玉ねぎ", quantity: 1, unit: "個" },
      { name: "にんじん", quantity: 1, unit: "本" },
      { name: "しょうゆ", quantity: 3, unit: "大さじ" },
      { name: "砂糖", quantity: 2, unit: "大さじ" },
    ],
    steps: ["じゃがいもと玉ねぎ、にんじんを、食べやすい大きさに切る。", "鍋で牛肉を炒め、野菜を加えて、さらに炒める。", "水とだし、調味料を入れ、落としぶたをして、20分ほど煮る。"],
  },
  {
    name: "ほうれん草のおひたし",
    category: CATEGORY.副菜,
    description: "さっとゆでて、だしにひたすだけの、簡単な一品です。",
    cookMinutes: 10,
    servings: 2,
    ingredients: [
      { name: "ほうれん草", quantity: 1, unit: "束" },
      { name: "しょうゆ", quantity: 1, unit: "大さじ" },
      { name: "かつお節", quantity: null, unit: "適量" },
    ],
    steps: ["ほうれん草をゆでて、水にとる。", "水気をしぼり、食べやすい長さに切る。", "しょうゆをかけ、かつお節をのせる。"],
  },
  {
    name: "豆腐とわかめのみそ汁",
    category: CATEGORY.汁物,
    description: "毎日食べたい、基本のみそ汁です。",
    cookMinutes: 10,
    servings: 2,
    favorite: true,
    ingredients: [
      { name: "豆腐", quantity: 0.5, unit: "丁" },
      { name: "わかめ(乾燥)", quantity: 1, unit: "大さじ" },
      { name: "みそ", quantity: 2, unit: "大さじ" },
    ],
    steps: ["だしを温め、豆腐とわかめを入れる。", "火を弱めて、みそを溶き入れる。"],
  },
  {
    name: "鶏のから揚げ",
    category: CATEGORY.主菜,
    description: "しょうがとにんにくを効かせた、冷めてもおいしいから揚げです。",
    cookMinutes: 30,
    servings: 3,
    ingredients: [
      { name: "鶏もも肉", quantity: 400, unit: "g" },
      { name: "しょうが(すりおろし)", quantity: 1, unit: "かけ" },
      { name: "しょうゆ", quantity: 2, unit: "大さじ" },
      { name: "片栗粉", quantity: 4, unit: "大さじ" },
    ],
    steps: ["鶏肉を一口大に切り、調味料をもみ込んで、15分おく。", "片栗粉をまぶし、170度の油で揚げる。"],
  },
  {
    name: "かぼちゃの煮物",
    category: CATEGORY.副菜,
    description: "かぼちゃの甘みを生かした、やさしい味の煮物です。",
    cookMinutes: 20,
    servings: 3,
    ingredients: [
      { name: "かぼちゃ", quantity: 0.25, unit: "個" },
      { name: "砂糖", quantity: 1, unit: "大さじ" },
      { name: "しょうゆ", quantity: 1, unit: "大さじ" },
    ],
    steps: ["かぼちゃを一口大に切る。", "水と調味料を入れ、落としぶたをして、15分ほど煮る。"],
  },
  {
    name: "プリン",
    category: CATEGORY.デザート,
    description: "オーブンを使わない、鍋で作るなめらかなプリンです。",
    cookMinutes: 45,
    servings: 4,
    ingredients: [
      { name: "卵", quantity: 3, unit: "個" },
      { name: "牛乳", quantity: 400, unit: "ml" },
      { name: "砂糖", quantity: 60, unit: "g" },
    ],
    steps: ["卵、牛乳、砂糖を混ぜて、こす。", "器に入れ、蒸し器で、弱火で15分蒸す。", "冷蔵庫で冷やす。"],
  },
];

async function seed(request: APIRequestContext) {
  await resetRecipes(request);
  for (const s of SAMPLES) {
    const created = await request.post("/api/recipes", {
      data: {
        name: s.name,
        category_id: s.category,
        description: s.description,
        cook_minutes: s.cookMinutes,
        servings: s.servings,
        ingredients: s.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, grams: i.grams ?? null })),
        steps: s.steps.map((body) => ({ body })),
      },
    });
    if (!created.ok()) throw new Error(`登録できませんでした: ${s.name} (${created.status()})`);
    if (s.favorite) {
      const { id } = await created.json();
      await request.patch(`/api/recipes/${id}/favorite`, { data: { is_favorite: true } });
    }
  }
}

/** 開発用の画面に出る、黒い「N」のマークを消す(画像に写さない) */
async function hideDevBadge(page: Page) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

async function shot(page: Page, name: string) {
  await hideDevBadge(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

test.use({ viewport: { width: 1000, height: 760 }, reducedMotion: "reduce" });
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ request }) => {
  await seed(request);
});

test("@screenshots 一覧", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /プリン/ })).toBeVisible();
  await shot(page, "list");
});

test("@screenshots 検索の入力候補", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /プリン/ })).toBeVisible();
  await page.getByRole("combobox", { name: "レシピ名・材料名で検索" }).fill("しょ");
  await expect(page.getByRole("option").first()).toBeVisible();
  await shot(page, "suggest");
});

test("@screenshots 詳細", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /肉じゃが/ }).click();
  await expect(page.getByRole("heading", { name: "肉じゃが" })).toBeVisible();
  await shot(page, "detail");
});

test("@screenshots 登録(入力の誤り)", async ({ page }) => {
  await page.goto("/recipes/new");
  await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
  await page.getByLabel("レシピ名(必須)").fill("オムライス");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("カテゴリを選んでください")).toBeVisible();
  await shot(page, "form-error");
});

test("@screenshots 登録(入力済み)", async ({ page }) => {
  await page.goto("/recipes/new");
  await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
  await page.getByLabel("レシピ名(必須)").fill("オムライス");
  await page.getByRole("combobox", { name: "カテゴリ(必須)" }).click();
  await page.getByRole("option", { name: /主食/ }).click();
  await page.getByRole("combobox", { name: "調理時間" }).click();
  await page.getByRole("option", { name: "25分", exact: true }).click();
  await page.getByRole("combobox", { name: "人数" }).click();
  await page.getByRole("option", { name: "2人分", exact: true }).click();
  await page.getByLabel("材料1の名前").fill("卵");
  await page.getByLabel("材料1の数量").fill("4");
  await page.getByRole("combobox", { name: "材料1の単位" }).click();
  await page.getByRole("option", { name: "個", exact: true }).click();
  await page.getByRole("button", { name: "+ 材料を追加" }).click();
  await page.getByLabel("材料2の名前").fill("ごはん");
  await page.getByLabel("材料2の数量").fill("300");
  await page.getByRole("combobox", { name: "材料2の単位" }).click();
  await page.getByRole("option", { name: "g", exact: true }).click();
  await page.getByLabel("手順1", { exact: true }).fill("ごはんをケチャップで炒める。");
  await shot(page, "form");
});
