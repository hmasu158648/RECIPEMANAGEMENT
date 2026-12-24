// 機能要件(docs/requirements/functional.md)の受け入れ条件を、画面を実際に操作して確かめる(F-01〜F-11)。
// F-12(入力候補)は suggest.spec.ts、「画面を離れるときの確認」は leave-guard.spec.ts、動きと読み上げは
// motion.spec.ts と a11y.spec.ts で確かめている。API だけの条件は、backend/tests(pytest)で確かめている。

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { CATEGORY, resetRecipes } from "./helpers";

type Seed = {
  name: string;
  category: number;
  cookMinutes?: number | null;
  description?: string;
  ingredients?: { name: string; quantity?: number | null; unit?: string | null }[];
  steps?: string[];
  favorite?: boolean;
};

/** レシピを API で登録し、番号を返す(順番に呼ぶと、あとのものが「新しい」) */
async function seed(request: APIRequestContext, s: Seed): Promise<number> {
  const response = await request.post("/api/recipes", {
    data: {
      name: s.name,
      category_id: s.category,
      description: s.description ?? null,
      cook_minutes: s.cookMinutes ?? null,
      servings: null,
      ingredients: (s.ingredients ?? [{ name: "材料" }]).map((i) => ({
        name: i.name,
        quantity: i.quantity ?? null,
        unit: i.unit ?? null,
        grams: null,
      })),
      steps: (s.steps ?? ["作る"]).map((body) => ({ body })),
    },
  });
  if (!response.ok()) throw new Error(`登録できませんでした: ${s.name}`);
  const { id } = await response.json();
  if (s.favorite) await request.patch(`/api/recipes/${id}/favorite`, { data: { is_favorite: true } });
  return id;
}

test.beforeEach(async ({ request }) => {
  await resetRecipes(request);
});

const rowLink = (page: Page, name: string) => page.getByRole("link", { name: new RegExp(name) });
const notice = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ });

async function pickOption(page: Page, combobox: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: combobox }).click();
  await page.getByRole("option", { name: option, exact: typeof option === "string" }).click();
}

/** 選択欄に、いま出ている値(右端の ▼ は含めない) */
const chosen = (page: Page, combobox: string) =>
  page.getByRole("combobox", { name: combobox }).locator("[data-slot=select-value]");

/** 登録画面で、必須項目を入れる */
async function fillRequired(page: Page, name = "テスト料理") {
  await page.getByLabel("レシピ名(必須)").fill(name);
  await pickOption(page, "カテゴリ(必須)", /主菜/);
  await page.getByLabel("材料1の名前").fill("材料A");
  await page.getByLabel("手順1", { exact: true }).fill("手順A");
}

/** 成功のお知らせが出て、3秒たつと消える(前後1秒ほどの、ずれは許す) */
async function expectNoticeForThreeSeconds(page: Page, text: string) {
  await expect(notice(page)).toHaveText(text);
  const shown = Date.now();
  await expect(notice(page)).toBeHidden({ timeout: 6000 });
  const seconds = (Date.now() - shown) / 1000;
  expect(seconds).toBeGreaterThan(2);
  expect(seconds).toBeLessThan(4);
}

const save = (page: Page) => page.getByRole("button", { name: "保存" });

// ---------------------------------------------------------------- F-01 登録

test.describe("F-01 登録", () => {
  test("必須項目を入れて保存すると、詳細が出て、「登録しました」が出て、3秒で消える", async ({ page }) => {
    await page.goto("/recipes/new");
    await fillRequired(page, "新しい料理");
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "新しい料理" })).toBeVisible();
    await expectNoticeForThreeSeconds(page, "登録しました");
  });

  test("必須が空(空白だけも空)なら、保存されず、足りない項目が出る", async ({ page, request }) => {
    await page.goto("/recipes/new");
    await page.getByLabel("レシピ名(必須)").fill("   ");
    await page.getByLabel("材料1の名前").fill("  ");
    await page.getByLabel("手順1", { exact: true }).fill("  ");
    await save(page).click();
    for (const message of ["レシピ名を入力してください", "カテゴリを選んでください", "材料名を入力してください", "手順を入力してください"]) {
      await expect(page.getByText(message)).toBeVisible();
    }
    await expect(page).toHaveURL(/\/recipes\/new$/);
    expect(await (await request.get("/api/recipes")).json()).toHaveLength(0);
  });

  test("長さや範囲を超えた値は、保存されず、理由が出る", async ({ page }) => {
    await page.goto("/recipes/new");
    await page.getByLabel("レシピ名(必須)").fill("あ".repeat(101));
    await page.getByLabel("説明", { exact: true }).fill("あ".repeat(1001));
    await page.getByLabel("材料1の名前").fill("あ".repeat(101));
    await page.getByLabel("材料1の数量").fill("0");
    await pickOption(page, "材料1の単位", "g");
    await page.getByLabel("材料1の目安(g)").fill("0");
    await page.getByLabel("手順1", { exact: true }).fill("あ".repeat(501));
    await save(page).click();
    for (const message of [
      "レシピ名は100文字までです",
      "説明は1000文字までです",
      "材料名は100文字までです",
      /数量は、0\.5・1\/2・1 1\/2 のように/,
      /目安は0より大きく999999\.9まで/,
      "手順は500文字までです",
    ]) {
      await expect(page.getByText(message)).toBeVisible();
    }
    await expect(page).toHaveURL(/\/recipes\/new$/);
  });

  test("数量とグラム数は、上限と小数の桁数を超えると、保存されず、理由が出る", async ({ page }) => {
    await page.goto("/recipes/new");
    await fillRequired(page);
    await pickOption(page, "材料1の単位", "g");
    const quantityError = page.getByText(/数量は、0\.5・1\/2・1 1\/2 のように/);
    const gramsError = page.getByText(/目安は0より大きく999999\.9まで/);

    for (const bad of ["-1", "100000", "0.125"]) {
      await page.getByLabel("材料1の数量").fill(bad);
      await save(page).click();
      await expect(quantityError, `数量 ${bad}`).toBeVisible();
      await page.getByLabel("材料1の数量").fill("1"); // 次の値のために、誤りを消しておく
      await expect(quantityError).toBeHidden();
    }
    for (const bad of ["-1", "1000000", "0.25"]) {
      await page.getByLabel("材料1の目安(g)").fill(bad);
      await save(page).click();
      await expect(gramsError, `グラム数 ${bad}`).toBeVisible();
      await page.getByLabel("材料1の目安(g)").fill("1");
      await expect(gramsError).toBeHidden();
    }
    await expect(page).toHaveURL(/\/recipes\/new$/);

    // 上限ちょうどは、保存できる
    await page.getByLabel("材料1の数量").fill("99999.99");
    await page.getByLabel("材料1の目安(g)").fill("999999.9");
    await save(page).click();
    await expect(page.getByRole("button", { name: "材料A 99999.99 g (約999999.9g)" })).toBeVisible();
  });

  test("調理時間は5〜180分(5分単位)、人数は1〜10人分から選べる。「選ばない」で空欄に戻り、未入力で保存される", async ({ page, request }) => {
    await page.goto("/recipes/new");
    await fillRequired(page);
    const minutes = page.getByRole("combobox", { name: "調理時間" });
    const servings = page.getByRole("combobox", { name: "人数" });
    await expect(chosen(page, "調理時間")).toHaveText(""); // 初めは空欄
    await expect(chosen(page, "人数")).toHaveText("");

    await minutes.click();
    await expect(page.getByRole("option")).toHaveText(["選ばない", ...Array.from({ length: 36 }, (_, i) => `${(i + 1) * 5}分`)]);
    await page.getByRole("option", { name: "15分", exact: true }).click();
    await expect(chosen(page, "調理時間")).toHaveText("15分");
    await servings.click();
    await expect(page.getByRole("option")).toHaveText(["選ばない", ...Array.from({ length: 10 }, (_, i) => `${i + 1}人分`)]);
    await page.getByRole("option", { name: "3人分", exact: true }).click();
    await expect(chosen(page, "人数")).toHaveText("3人分");

    await pickOption(page, "人数", "選ばない");
    await expect(chosen(page, "人数")).toHaveText("");
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "テスト料理" })).toBeVisible();
    const [{ id }] = await (await request.get("/api/recipes")).json();
    expect(await (await request.get(`/api/recipes/${id}`)).json()).toMatchObject({ cook_minutes: 15, servings: null });
  });

  test("数量は「0.5」「1/2」「1 1/2」で入れられ、0.5 は「1/2」と表示される。1/0 や文字は保存されない", async ({ page }) => {
    await page.goto("/recipes/new");
    await fillRequired(page);
    await page.getByLabel("材料1の名前").fill("甲");
    await page.getByLabel("材料1の数量").fill("0.5");
    await pickOption(page, "材料1の単位", "カップ");
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料2の名前").fill("乙");
    await page.getByLabel("材料2の数量").fill("1/2");
    await pickOption(page, "材料2の単位", "カップ");
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料3の名前").fill("丙");
    await page.getByLabel("材料3の数量").fill("1 1/2");
    await pickOption(page, "材料3の単位", "カップ");

    // 先に、悪い値で保存できないことを確かめる
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料4の名前").fill("丁");
    await pickOption(page, "材料4の単位", "g");
    for (const bad of ["1/0", "abc"]) {
      await page.getByLabel("材料4の数量").fill(bad);
      await save(page).click();
      await expect(page.getByText(/数量は、0\.5・1\/2・1 1\/2 のように/)).toBeVisible();
      await expect(page).toHaveURL(/\/recipes\/new$/);
    }
    await page.getByRole("button", { name: "材料4を削除" }).click();
    await expect(page.getByLabel("材料4の名前")).toHaveCount(0);

    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "テスト料理" })).toBeVisible();
    await expect(page.getByRole("button", { name: "甲 1/2 カップ" })).toBeVisible();
    await expect(page.getByRole("button", { name: "乙 1/2 カップ" })).toBeVisible();
    await expect(page.getByRole("button", { name: "丙 1 1/2 カップ" })).toBeVisible();
  });

  test("数量と単位の組み合わせ: 保存できる形と、できない形", async ({ page }) => {
    await page.goto("/recipes/new");
    await fillRequired(page);

    // 保存できない3つの形を、1行ずつ作る
    await page.getByLabel("材料1の名前").fill("甲");
    await page.getByLabel("材料1の数量").fill("1");
    await pickOption(page, "材料1の単位", "少々");
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料2の名前").fill("乙");
    await page.getByLabel("材料2の数量").fill("2");
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料3の名前").fill("丙");
    await pickOption(page, "材料3の単位", "g");
    await save(page).click();
    // 少々・適量を選ぶと、数量は消えて入力できなくなる(「数量は空にしてください」の誤りは起きない)
    await expect(page.getByLabel("材料1の数量")).toBeDisabled();
    await expect(page.getByLabel("材料1の数量")).toHaveValue("");
    await expect(page.getByText("単位を選んでください")).toBeVisible(); // 数量だけ
    await expect(page.getByText("数量を入力してください")).toBeVisible(); // 単位だけ
    await expect(page).toHaveURL(/\/recipes\/new$/);

    // 保存できる形に直す: 甲=少々(数量なし)、乙=両方空、丙=数量+単位
    await page.getByLabel("材料2の数量").fill("");
    await page.getByLabel("材料3の数量").fill("100");
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "テスト料理" })).toBeVisible();
    await expect(page.getByRole("button", { name: "甲 少々" })).toBeVisible();
    await expect(page.getByRole("button", { name: "乙", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "丙 100 g" })).toBeVisible();
  });

  for (const { kind, last } of [
    { kind: "材料", last: "材料50の名前" },
    { kind: "手順", last: "手順50" },
  ]) {
    test(`${kind}の行は、1件以上50件以下。50件で追加できなくなり、1件では削除できない`, async ({ page }) => {
      await page.goto("/recipes/new");
      await expect(page.getByRole("button", { name: `${kind}1を削除` })).toBeDisabled();
      const add = page.getByRole("button", { name: `+ ${kind}を追加` });
      for (let i = 0; i < 49; i++) await add.click();
      await expect(page.getByLabel(last, { exact: true })).toBeVisible();
      await expect(add).toBeDisabled();
      // 1行消すと、また追加できる
      await page.getByRole("button", { name: `${kind}50を削除` }).click();
      await expect(page.getByLabel(last, { exact: true })).toHaveCount(0);
      await expect(add).toBeEnabled();
    });
  }

  test("挿入と入れ替えのあと、画面の上からの順番で保存され、詳細も同じ順で出る", async ({ page }) => {
    await page.goto("/recipes/new");
    await fillRequired(page);
    await page.getByLabel("材料1の名前").fill("A");
    await page.getByRole("button", { name: "+ 材料を追加" }).click();
    await page.getByLabel("材料2の名前").fill("B");
    await page.getByRole("button", { name: "材料1の下に行を追加" }).click(); // A の下に、空の行
    await page.getByLabel("材料2の名前").fill("C"); // A, C, B
    await page.getByRole("button", { name: "材料1を1つ下へ" }).click(); // C, A, B
    await page.getByLabel("手順1", { exact: true }).fill("一番");
    await page.getByRole("button", { name: "+ 手順を追加" }).click();
    await page.getByLabel("手順2", { exact: true }).fill("二番");
    await page.getByRole("button", { name: "手順2を1つ上へ" }).click(); // 二番, 一番
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "テスト料理" })).toBeVisible();
    const ingredients = page.locator("section", { has: page.getByRole("heading", { name: "材料" }) }).getByRole("button");
    await expect(ingredients).toHaveText(["C", "A", "B"]);
    const steps = page.locator("section", { has: page.getByRole("heading", { name: "手順" }) }).getByRole("button");
    await expect(steps).toHaveText(["1. 二番", "2. 一番"]);
  });
});

// ---------------------------------------------------------------- F-02 一覧

test.describe("F-02 一覧", () => {
  test("初期は新しい順。各行に、名前・カテゴリ・調理時間・お気に入りが出る", async ({ page, request }) => {
    await seed(request, { name: "古い料理", category: CATEGORY.副菜, cookMinutes: 15 });
    await seed(request, { name: "新しい料理", category: CATEGORY.主菜, favorite: true });
    await page.goto("/");
    const first = page.locator("ul.divide-y > li").first();
    await expect(first).toContainText("新しい料理");
    await expect(first).toContainText("主菜");
    await expect(first.getByRole("button", { name: /お気に入り/ })).toHaveAttribute("aria-pressed", "true");
    const second = page.locator("ul.divide-y > li").nth(1);
    await expect(second).toContainText("古い料理");
    await expect(second).toContainText("副菜");
    await expect(second).toContainText("15分");
  });

  test("0件のときは、その旨と、登録への案内が出る", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("レシピがまだありません")).toBeVisible();
    await expect(page.getByRole("link", { name: "新規登録" }).first()).toBeVisible();
  });
});

// ---------------------------------------------------------------- F-03 詳細

test.describe("F-03 詳細", () => {
  test("全項目が出る。日時は日本時間の形で、登録直後は作成と更新が同じ。「済み」の印は再読み込みで戻る", async ({ page, request }) => {
    const id = await seed(request, {
      name: "詳細の料理",
      category: CATEGORY.汁物,
      cookMinutes: 30,
      description: "説明の文章",
      ingredients: [{ name: "具", quantity: 2, unit: "個" }],
      steps: ["ひとつめ", "ふたつめ"],
    });
    await page.goto(`/recipes/detail?id=${id}`);
    await expect(page.getByRole("heading", { level: 1, name: "詳細の料理" })).toBeVisible();
    await expect(page.getByText("説明の文章")).toBeVisible();
    await expect(page.getByText(/汁物 \/ 30分/)).toBeVisible();
    await expect(page.getByRole("button", { name: "具 2 個" })).toBeVisible();
    await expect(page.getByRole("button", { name: "1. ひとつめ" })).toBeVisible();

    const dates = await page.getByText(/作成: .* \/ 更新: /).textContent();
    const match = dates?.match(/作成: (\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}) \/ 更新: (\d{4}\/\d{2}\/\d{2} \d{2}:\d{2})/);
    expect(match).not.toBeNull();
    expect(match![1]).toBe(match![2]);

    const step = page.getByRole("button", { name: "1. ひとつめ" });
    await step.click();
    await expect(step).toHaveAttribute("aria-pressed", "true");
    await expect(step).toHaveClass(/line-through/);
    await step.click();
    await expect(step).toHaveAttribute("aria-pressed", "false");
    await step.click();
    await page.reload();
    await expect(page.getByRole("button", { name: "1. ひとつめ" })).toHaveAttribute("aria-pressed", "false");
  });

  test("人数、目安のグラム数、お気に入りの状態も出る。一覧には、日時が出ない", async ({ page, request }) => {
    const created = await request.post("/api/recipes", {
      data: {
        name: "全項目の料理", category_id: CATEGORY.主食, servings: 4,
        ingredients: [{ name: "米", quantity: 2, unit: "カップ", grams: 340.5 }], steps: [{ body: "炊く" }],
      },
    });
    const { id } = await created.json();
    await request.patch(`/api/recipes/${id}/favorite`, { data: { is_favorite: true } });
    await page.goto(`/recipes/detail?id=${id}`);
    await expect(page.getByText("主食 / 4人分")).toBeVisible();
    await expect(page.getByRole("button", { name: "米 2 カップ (約340.5g)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /全項目の料理: / })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("link", { name: /一覧へ戻る/ }).click();
    await expect(rowLink(page, "全項目の料理")).toBeVisible();
    await expect(page.locator("main, body").first()).not.toContainText(/\d{4}\/\d{2}\/\d{2}/);
  });

  test("材料の「済み」の印は、もう一度押すと戻る。他の画面へ移っても、元に戻る", async ({ page, request }) => {
    const id = await seed(request, { name: "印の料理", category: CATEGORY.主菜, ingredients: [{ name: "具" }] });
    await page.goto(`/recipes/detail?id=${id}`);
    const item = page.getByRole("button", { name: "具", exact: true });
    await item.click();
    await expect(item).toHaveClass(/line-through/);
    await item.click();
    await expect(item).not.toHaveClass(/line-through/);
    await item.click();
    await expect(item).toHaveClass(/line-through/);
    await page.getByRole("link", { name: /一覧へ戻る/ }).click();
    await rowLink(page, "印の料理").click();
    await expect(item).toBeVisible();
    await expect(item).not.toHaveClass(/line-through/);
  });

  test.describe("日本時間ではない地域の PC でも", () => {
    test.use({ timezoneId: "America/New_York" });

    test("作成日と更新日は、日本時間で出る(日付をまたぐ場合も)", async ({ page, request }) => {
      const id = await seed(request, { name: "日時の料理", category: CATEGORY.主菜 });
      // 日時だけを、決まった値に差し替えて表示する
      await page.route(`**/api/recipes/${id}`, async (route) => {
        const response = await route.fetch();
        const recipe = await response.json();
        await route.fulfill({
          response,
          json: { ...recipe, created_at: "2026-12-16T15:30:00Z", updated_at: "2026-12-17T01:30:00Z" },
        });
      });
      await page.goto(`/recipes/detail?id=${id}`);
      await expect(page.getByText("作成: 2026/12/17 00:30 / 更新: 2026/12/17 10:30")).toBeVisible();
    });
  });

  test("存在しないレシピは「見つかりません」と出る", async ({ page }) => {
    await page.goto("/recipes/detail?id=999999");
    await expect(page.getByText("レシピが見つかりません")).toBeVisible();
  });
});

// ---------------------------------------------------------------- F-04 編集 / F-05 削除

test.describe("F-04 編集・F-05 削除", () => {
  test("編集: 入力欄に内容が入っていて、保存すると「保存しました」が出て、詳細に反映される", async ({ page, request }) => {
    const id = await seed(request, { name: "編集前", category: CATEGORY.主菜, cookMinutes: 20 });
    await page.goto(`/recipes/edit?id=${id}`);
    await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("編集前");
    await expect(chosen(page, "調理時間")).toHaveText("20分");
    await page.getByLabel("レシピ名(必須)").fill("編集後");
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "編集後" })).toBeVisible();
    await expectNoticeForThreeSeconds(page, "保存しました");
    await page.goto("/");
    await expect(rowLink(page, "編集後")).toBeVisible();
    await expect(rowLink(page, "編集前")).toHaveCount(0);
  });

  test("編集: 調理時間と人数が一覧にない値でも、選ばれた状態で開き、そのまま保存しても変わらない", async ({ page, request }) => {
    const created = await request.post("/api/recipes", {
      data: { name: "一覧にない値", category_id: CATEGORY.主菜, cook_minutes: 12, servings: 12, ingredients: [{ name: "材料A" }], steps: [{ body: "手順A" }] },
    });
    const { id } = await created.json();
    await page.goto(`/recipes/edit?id=${id}`);
    const minutes = page.getByRole("combobox", { name: "調理時間" });
    await expect(chosen(page, "調理時間")).toHaveText("12分");
    await expect(chosen(page, "人数")).toHaveText("12人分");
    // ほかの値を選んだあとでも、元の値に戻せる(並びは、数の順)
    await pickOption(page, "調理時間", "30分");
    await minutes.click();
    await expect(page.getByRole("option").nth(3)).toHaveText("12分");
    await page.getByRole("option", { name: "12分", exact: true }).click();
    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "一覧にない値" })).toBeVisible();
    expect(await (await request.get(`/api/recipes/${id}`)).json()).toMatchObject({ cook_minutes: 12, servings: 12 });
  });

  test("編集: 保存せずに戻ると、内容は変わらない(入力の条件は登録と同じ)", async ({ page, request }) => {
    const id = await seed(request, { name: "そのまま", category: CATEGORY.主菜 });
    await page.goto(`/recipes/edit?id=${id}`);
    await page.getByLabel("レシピ名(必須)").fill("");
    await save(page).click();
    await expect(page.getByText("レシピ名を入力してください")).toBeVisible();
    await page.getByRole("link", { name: "キャンセル" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "そのまま" })).toBeVisible();
  });

  test("削除: 確認が出て、[いいえ] なら残り、[はい] なら消えて「削除しました」が出る", async ({ page, request }) => {
    const id = await seed(request, { name: "消す料理", category: CATEGORY.主菜 });
    await page.goto(`/recipes/detail?id=${id}`);
    await page.getByRole("button", { name: "削除" }).click();
    await expect(page.getByText("このレシピを削除しますか?")).toBeVisible();
    await page.getByRole("button", { name: "いいえ" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    expect((await request.get(`/api/recipes/${id}`)).status()).toBe(200);

    await page.getByRole("button", { name: "削除" }).click();
    await page.getByRole("button", { name: "はい" }).click();
    await expect(page.getByText("レシピがまだありません")).toBeVisible();
    await expectNoticeForThreeSeconds(page, "削除しました");
    expect((await request.get(`/api/recipes/${id}`)).status()).toBe(404);
  });
});

// ---------------------------------------------------------------- F-06〜F-08, F-11 絞り込み・検索・並び替え

test.describe("F-06 カテゴリ・F-07 お気に入り・F-08 検索・F-11 並び替え", () => {
  test.beforeEach(async ({ request }) => {
    await seed(request, { name: "鶏肉と玉ねぎの炒め物", category: CATEGORY.主菜, cookMinutes: 20, ingredients: [{ name: "鶏肉" }, { name: "玉ねぎ" }], favorite: true });
    await seed(request, { name: "玉ねぎのみそ汁", category: CATEGORY.汁物, cookMinutes: 10, ingredients: [{ name: "玉ねぎ" }, { name: "みそ" }] });
    await seed(request, { name: "ゆで卵", category: CATEGORY.副菜, ingredients: [{ name: "卵" }] });
    await seed(request, { name: "あさりの酒蒸し", category: CATEGORY.主菜, cookMinutes: 5, ingredients: [{ name: "あさり" }], favorite: true });
  });

  const search = async (page: Page, text: string) => {
    await page.getByRole("combobox", { name: "レシピ名・材料名で検索" }).fill(text);
    await page.getByRole("button", { name: "検索", exact: true }).click();
  };

  test("F-06 カテゴリを1つ選ぶとそのカテゴリだけ。「すべて」で解除される", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("全部で 4件")).toBeVisible();
    await pickOption(page, "カテゴリ", /主菜/);
    await expect(page.getByText("絞り込み: 2件")).toBeVisible();
    await expect(rowLink(page, "ゆで卵")).toHaveCount(0);
    await pickOption(page, "カテゴリ", /すべて/);
    await expect(page.getByText("全部で 4件")).toBeVisible();
  });

  test("F-07 お気に入りは、一覧と詳細で切り替えられ、再読み込みしても保たれ、絞り込める", async ({ page }) => {
    await page.goto("/");
    const mark = page.getByRole("button", { name: /ゆで卵: / });
    await expect(mark).toHaveAttribute("aria-pressed", "false");
    await mark.click();
    await expect(mark).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(page.getByRole("button", { name: /ゆで卵: / })).toHaveAttribute("aria-pressed", "true");

    // 詳細で解除する
    await rowLink(page, "ゆで卵").click();
    const detailMark = page.getByRole("button", { name: /ゆで卵: / });
    await expect(detailMark).toHaveAttribute("aria-pressed", "true");
    await detailMark.click();
    await expect(detailMark).toHaveAttribute("aria-pressed", "false");

    await page.goto("/");
    await page.getByRole("checkbox", { name: /お気に入りのみ/ }).click();
    await expect(page.getByText("絞り込み: 2件")).toBeVisible();
    await expect(rowLink(page, "ゆで卵")).toHaveCount(0);
  });

  test("F-08 レシピ名・材料名の一部で探せる。複数の言葉は、すべて含むものだけ。0件のときは、その旨が出る", async ({ page }) => {
    await page.goto("/");
    await search(page, "みそ");
    await expect(page.getByText("「みそ」で 1件")).toBeVisible();
    await search(page, "酒蒸");
    await expect(rowLink(page, "あさりの酒蒸し")).toBeVisible();
    await search(page, "鶏肉 玉ねぎ");
    await expect(page.getByText("「鶏肉 玉ねぎ」で 1件")).toBeVisible();
    await expect(rowLink(page, "鶏肉と玉ねぎの炒め物")).toBeVisible();
    await search(page, "たまご"); // 「卵」とは別の言葉として扱う
    await expect(page.getByText("条件に合うレシピはありません")).toBeVisible();
  });

  test("F-08 検索欄を空にすると、[検索] を押さなくても全件に戻る。カテゴリの絞り込みは保たれる", async ({ page }) => {
    await page.goto("/");
    await pickOption(page, "カテゴリ", /主菜/);
    await search(page, "玉ねぎ");
    await expect(page.getByText("「玉ねぎ」で 1件")).toBeVisible();
    await page.getByRole("combobox", { name: "レシピ名・材料名で検索" }).fill("");
    await expect(page.getByText("絞り込み: 2件")).toBeVisible();

    // 空白だけにしたときも、同じ
    await search(page, "玉ねぎ");
    await expect(page.getByText("「玉ねぎ」で 1件")).toBeVisible();
    await page.getByRole("combobox", { name: "レシピ名・材料名で検索" }).fill("  ");
    await expect(page.getByText("絞り込み: 2件")).toBeVisible();
  });

  test("F-11 4つの並び順で並ぶ。調理時間が短い順は、未入力が最後。条件は保たれ、詳細から戻っても保たれ、再読み込みで戻る", async ({ page }) => {
    await page.goto("/");
    const order = async () => (await page.locator("ul.divide-y > li").allInnerTexts());

    await pickOption(page, "並び", "古い順");
    await expect.poll(async () => (await order())[0]).toContain("鶏肉と玉ねぎの炒め物");
    expect((await order())[0]).toContain("鶏肉と玉ねぎの炒め物");

    await pickOption(page, "並び", "調理時間が短い順");
    await expect.poll(async () => (await order())[0]).toContain("あさりの酒蒸し"); // 5分
    expect((await order()).at(-1)).toContain("ゆで卵"); // 未入力は最後

    await pickOption(page, "並び", "名前順");
    await expect.poll(async () => (await order())[0]).toContain("あさり");

    // 検索したまま並び順を変えても、検索は保たれる
    await search(page, "玉ねぎ");
    await pickOption(page, "並び", "新しい順");
    await expect(page.getByText("「玉ねぎ」で 2件")).toBeVisible();
    expect((await order())[0]).toContain("玉ねぎのみそ汁");

    // 詳細から戻っても保たれる(初期値の「新しい順」と区別できるように、「古い順」で確かめる)
    await pickOption(page, "並び", "古い順");
    await expect.poll(async () => (await order())[0]).toContain("鶏肉と玉ねぎの炒め物");
    await rowLink(page, "玉ねぎのみそ汁").click();
    await expect(page.getByRole("heading", { level: 1, name: "玉ねぎのみそ汁" })).toBeVisible();
    await page.getByRole("link", { name: /一覧へ戻る/ }).click();
    await expect(page.getByRole("combobox", { name: "並び" })).toContainText("古い順");
    await expect(page.getByText("「玉ねぎ」で 2件")).toBeVisible();
    expect((await order())[0]).toContain("鶏肉と玉ねぎの炒め物");

    // 再読み込みで、初期値に戻る
    await page.reload();
    await expect(page.getByRole("combobox", { name: "並び" })).toContainText("新しい順");
  });
});

// ---------------------------------------------------------------- F-09 書き出し

test.describe("F-09 書き出し", () => {
  test("検索中でも全レシピが、recipes-年月日.json として保存され、中身に id と日時がない。0件のときは押せない", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "書き出し", exact: true })).toBeDisabled();

    await seed(request, { name: "書き出し一", category: CATEGORY.主菜, favorite: true });
    await seed(request, { name: "書き出し二", category: CATEGORY.副菜 });
    await page.goto("/");
    await page.getByRole("combobox", { name: "レシピ名・材料名で検索" }).fill("一");
    await page.getByRole("button", { name: "検索", exact: true }).click();
    await expect(page.getByText("「一」で 1件")).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "書き出し", exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^recipes-\d{8}\.json$/);
    const text = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
    const data = JSON.parse(text);
    expect(data).toHaveLength(2); // 検索に関係なく、全レシピ
    expect(text).not.toMatch(/"id"|created_at|updated_at/);
    expect(text).toContain("\n  "); // 人が読める形(インデント付き)
    expect(data.find((r: { name: string }) => r.name === "書き出し一")).toMatchObject({ is_favorite: true });
  });

  test("接続できないときは、「書き出せませんでした」と出る", async ({ page, request }) => {
    await seed(request, { name: "書き出せない料理", category: CATEGORY.主菜 });
    await page.goto("/");
    await expect(rowLink(page, "書き出せない料理")).toBeVisible();
    await page.route("**/api/recipes/export", (route) => route.abort());
    await page.getByRole("button", { name: "書き出し", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "書き出せませんでした" })).toBeVisible();
  });
});

// ---------------------------------------------------------------- F-10 複製

test.describe("F-10 複製", () => {
  test("元の内容が入り、名前に「(コピー)」が付き、お気に入りは引き継がない。保存するまで増えず、保存すると別のレシピになる", async ({ page, request }) => {
    const id = await seed(request, {
      name: "元の料理",
      category: CATEGORY.主菜,
      cookMinutes: 25,
      favorite: true,
      ingredients: [{ name: "具A", quantity: 2, unit: "個" }],
      steps: ["元の手順"],
    });
    await page.goto(`/recipes/detail?id=${id}`);
    await page.getByRole("link", { name: "複製" }).click();
    await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("元の料理(コピー)");
    await expect(chosen(page, "調理時間")).toHaveText("25分");
    await expect(page.getByLabel("材料1の名前")).toHaveValue("具A");
    await expect(page.getByLabel("手順1", { exact: true })).toHaveValue("元の手順");
    expect(await (await request.get("/api/recipes")).json()).toHaveLength(1); // 保存するまで増えない

    await save(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "元の料理(コピー)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /元の料理\(コピー\): / })).toHaveAttribute("aria-pressed", "false");
    const all: { name: string; is_favorite: boolean }[] = await (await request.get("/api/recipes")).json();
    expect(all.map((r) => r.name).sort()).toEqual(["元の料理", "元の料理(コピー)"]);
    expect(all.find((r) => r.name === "元の料理")?.is_favorite).toBe(true); // 元は変わらない
  });

  test("説明、人数、数量・単位・グラム数もコピーされる。名前が長いときは、全体が100文字になるように削る", async ({ page, request }) => {
    const created = await request.post("/api/recipes", {
      data: {
        name: "あ".repeat(100), category_id: CATEGORY.主菜, description: "元の説明", servings: 3,
        ingredients: [{ name: "具A", quantity: 2, unit: "個", grams: 50 }], steps: [{ body: "元の手順" }],
      },
    });
    const { id } = await created.json();
    await page.goto(`/recipes/new?from=${id}`);
    await expect(page.getByLabel("レシピ名(必須)")).toHaveValue(`${"あ".repeat(95)}(コピー)`);
    await expect(chosen(page, "カテゴリ(必須)")).toContainText("主菜");
    await expect(page.getByLabel("説明", { exact: true })).toHaveValue("元の説明");
    await expect(chosen(page, "人数")).toHaveText("3人分");
    await expect(page.getByLabel("材料1の数量")).toHaveValue("2");
    await expect(chosen(page, "材料1の単位")).toHaveText("個");
    await expect(page.getByLabel("材料1の目安(g)")).toHaveValue("50");
  });

  test("[キャンセル] で元の詳細に戻る。存在しないレシピの複製は「見つかりません」", async ({ page, request }) => {
    const id = await seed(request, { name: "戻る先", category: CATEGORY.主菜 });
    await page.goto(`/recipes/new?from=${id}`);
    await page.getByRole("link", { name: "キャンセル" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "戻る先" })).toBeVisible();

    await page.goto("/recipes/new?from=999999");
    await expect(page.getByText("レシピが見つかりません")).toBeVisible();
  });
});
