// 検索の入力候補(F-12)。docs/requirements/screens.md の3章の動きを確かめる。

import { expect, test, type Page } from "@playwright/test";
import { CATEGORY, createRecipes, resetRecipes } from "./helpers";

const searchBox = (page: Page) => page.getByRole("combobox", { name: "レシピ名・材料名で検索" });
const options = (page: Page) => page.getByRole("option");
const count = (page: Page) => page.locator("p[aria-live=polite]");

test.beforeEach(async ({ request }) => {
  await resetRecipes(request);
  await createRecipes(request, [
    { name: "肉じゃが", category: CATEGORY.主菜, ingredients: ["じゃがいも", "にんじん", "ごま油"] },
    { name: "ほうれん草のおひたし", category: CATEGORY.副菜, ingredients: ["ほうれん草", "しょうゆ"] },
    { name: "みそ汁", category: CATEGORY.汁物, ingredients: ["豆腐", "みそ"] },
  ]);
});

async function openList(page: Page) {
  await page.goto("/");
  await expect(count(page)).toHaveText("全部で 3件");
  await settled(count(page));
}

// 画面が現れる動き(アニメーション)が終わって、位置が動かなくなるまで待つ
async function settled(target: ReturnType<typeof count>) {
  let previous: number | undefined;
  await expect
    .poll(
      async () => {
        const y = (await target.boundingBox())?.y;
        const stable = y !== undefined && y === previous;
        previous = y;
        return stable;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

test("先頭が一致する候補が、検索欄の下に重なって出る(下の一覧は押し下げられない)", async ({ page }) => {
  await openList(page);
  const before = await count(page).boundingBox();

  await searchBox(page).fill("に");
  await expect(options(page).filter({ hasText: "にんじん" })).toHaveText("にんじん(材料)");

  const after = await count(page).boundingBox();
  expect(after?.y).toBe(before?.y);
});

test("材料名には「(材料)」が付く。レシピ名には付かない", async ({ page }) => {
  await openList(page);
  await searchBox(page).fill("ごま");
  await expect(options(page)).toHaveText(["ごま油(材料)"]);

  await searchBox(page).fill("みそ");
  // 同じ順位(先頭が一致)のときは、短い名前が先
  await expect(options(page)).toHaveText(["みそ(材料)", "みそ汁"]);
});

test("ひらがなの入力で、漢字の名前が出る(辞書の読み込みを待つ)", async ({ page }) => {
  test.setTimeout(90_000);
  await openList(page);
  await searchBox(page).fill("にく");
  await expect(options(page).filter({ hasText: "肉じゃが" })).toBeVisible({ timeout: 60_000 });
});

test("↓ で選んで Enter を押すと、その名前で検索する", async ({ page }) => {
  await openList(page);
  const input = searchBox(page);
  await input.fill("じゃが");
  await expect(options(page).first()).toHaveText("じゃがいも(材料)");

  await input.press("ArrowDown");
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");

  await expect(input).toHaveValue("じゃがいも");
  await expect(count(page)).toHaveText("「じゃがいも」で 1件");
  await expect(options(page)).toHaveCount(0);
});

test("選んでいないときの Enter は、入力した言葉で検索する", async ({ page }) => {
  await openList(page);
  const input = searchBox(page);
  await input.fill("みそ");
  await expect(options(page).first()).toBeVisible();

  await input.press("Enter");
  await expect(count(page)).toHaveText("「みそ」で 1件");
});

test("候補をクリックすると、その名前で検索する", async ({ page }) => {
  await openList(page);
  await searchBox(page).fill("ほうれん");
  await options(page).filter({ hasText: "ほうれん草のおひたし" }).click();

  await expect(searchBox(page)).toHaveValue("ほうれん草のおひたし");
  await expect(count(page)).toHaveText("「ほうれん草のおひたし」で 1件");
});

test("Esc で候補が閉じる(入力した文字は残る)。検索欄の外を押しても閉じる", async ({ page }) => {
  await openList(page);
  const input = searchBox(page);
  await input.fill("に");
  await expect(options(page).first()).toBeVisible();
  await input.press("Escape");
  await expect(options(page)).toHaveCount(0);
  await expect(input).toHaveValue("に");

  await input.fill("み");
  await expect(options(page).first()).toBeVisible();
  await page.getByRole("heading", { name: "レシピ管理" }).click();
  await expect(options(page)).toHaveCount(0);
});

test("検索欄を空にすると、候補が閉じて、全件に戻る", async ({ page }) => {
  await openList(page);
  const input = searchBox(page);
  await input.fill("みそ");
  await input.press("Enter");
  await expect(count(page)).toHaveText("「みそ」で 1件");

  await input.fill("");
  await expect(options(page)).toHaveCount(0);
  await expect(count(page)).toHaveText("全部で 3件");
});

test("辞書が読めなくても、文字の一致だけで候補が出る(エラーは出さない)", async ({ page }) => {
  await page.route("**/dict/**", (route) => route.abort());
  await openList(page);
  const input = searchBox(page);

  await input.fill("じゃが");
  await expect(options(page).filter({ hasText: "肉じゃが" })).toBeVisible();

  // 読みが使えないので、ひらがなの「にく」では、漢字の名前は出ない
  await input.fill("にく");
  await expect(options(page)).toHaveCount(0);
  // 画面のエラー表示(role=alert で、文字が入っているもの)は、出ない。
  // 開発サーバーが置く、空の読み上げ用の要素(next-route-announcer)は、数えない。
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
});

// ---- F-12 の受け入れ条件のうち、上で確かめていないもの

test("読み: 「や」で漢字の名前も出る。「生姜」で、ひらがなの材料も出る。小書きの文字は区別する", async ({ page, request }) => {
  test.setTimeout(90_000);
  await resetRecipes(request);
  await createRecipes(request, [
    { name: "やきそば", category: CATEGORY.主食, ingredients: ["中華めん"] },
    { name: "焼きりんご", category: CATEGORY.デザート, ingredients: ["りんご"] },
    { name: "豚の生姜焼き", category: CATEGORY.主菜, ingredients: ["豚バラ肉", "バラの塩漬け"] },
    { name: "煮物", category: CATEGORY.副菜, ingredients: ["じゃがいも", "しょうが"] },
  ]);
  await page.goto("/");
  await expect(count(page)).toHaveText("全部で 4件");
  const input = searchBox(page);

  await input.fill("や");
  await expect(options(page).filter({ hasText: "焼きりんご" })).toBeVisible({ timeout: 60_000 }); // 辞書を待つ
  // 先頭が一致する2つが先、途中が一致するものは後。「じゃがいも」は出ない
  await expect(options(page)).toHaveText(["やきそば", "焼きりんご", "豚の生姜焼き"]);

  await input.fill("じゃ");
  await expect(options(page)).toHaveText(["じゃがいも(材料)"]);

  await input.fill("生姜");
  await expect(options(page)).toHaveText(["しょうが(材料)", "豚の生姜焼き"]);

  await input.fill("バラ");
  await expect(options(page)).toHaveText(["バラの塩漬け(材料)", "豚バラ肉(材料)"]);

  await input.fill("ぬぬぬ"); // 一致する名前がない
  await expect(options(page)).toHaveCount(0);
});

test("日本語の変換を確定する前でも、候補が出る", async ({ page, request }) => {
  await createRecipes(request, [{ name: "やきそば", category: CATEGORY.主食, ingredients: ["中華めん"] }]);
  await page.goto("/");
  await expect(count(page)).toHaveText("全部で 4件");
  await searchBox(page).click();
  await page.evaluate(() => {
    document.addEventListener("compositionend", () => document.body.setAttribute("data-composition-ended", ""));
  });
  // 日本語入力(IME)の、変換中の状態を作る
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "や", selectionStart: 1, selectionEnd: 1 });
  await expect(options(page).filter({ hasText: "やきそば" })).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-composition-ended"); // まだ、確定していない
});

test("候補は8件まで。同じ名前は1つだけ出る", async ({ page, request }) => {
  await resetRecipes(request);
  await createRecipes(
    request,
    Array.from({ length: 10 }, (_, i) => ({ name: `メニュー${i}`, category: CATEGORY.主菜, ingredients: ["カレー粉"] })),
  );
  await createRecipes(request, [{ name: "カレー粉", category: CATEGORY.その他, ingredients: ["カレー粉"] }]);
  await page.goto("/");
  await expect(count(page)).toHaveText("全部で 11件");
  await searchBox(page).fill("メニュー");
  await expect(options(page)).toHaveCount(8);
  await searchBox(page).fill("カレー");
  await expect(options(page)).toHaveText(["カレー粉"]); // レシピ名と材料名が同じなら、レシピ名として1つ
});

test("↑ で、下の候補から選べる", async ({ page }) => {
  await openList(page);
  const input = searchBox(page);
  await input.fill("みそ");
  await expect(options(page)).toHaveText(["みそ(材料)", "みそ汁"]);
  await input.press("ArrowUp");
  await expect(options(page).last()).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  await expect(input).toHaveValue("みそ汁");
});
