// キーボードだけでの操作と、読み上げ(スクリーンリーダー)への対応を確かめる。
// 見た目のコントラスト比は、色の値から計算して確かめた(自動テストには入れていない)。

import { expect, test, type Page } from "@playwright/test";
import { CATEGORY, createRecipes, resetRecipes } from "./helpers";

test.beforeEach(async ({ request }) => {
  await resetRecipes(request);
  await createRecipes(request, [
    { name: "肉じゃが", category: CATEGORY.主菜, ingredients: ["じゃがいも", "にんじん"] },
    { name: "みそ汁", category: CATEGORY.汁物, ingredients: ["豆腐"] },
  ]);
});

/** 操作できる部品のうち、読み上げ用の名前がないものを返す */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const selector = "a[href], button, input:not([type=hidden]), select, textarea, [role=combobox], [role=checkbox], [role=option]";
    const nameOf = (el: Element): string => {
      const label = el.getAttribute("aria-label");
      if (label) return label.trim();
      const by = el.getAttribute("aria-labelledby");
      if (by) return by.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const labels = (el as HTMLInputElement).labels;
      if (labels?.length) return Array.from(labels).map((l) => l.textContent).join(" ").trim();
      return (el.textContent ?? "").trim() || el.getAttribute("title") || "";
    };
    return Array.from(document.querySelectorAll(selector))
      .filter((el) => (el as HTMLElement).checkVisibility?.() ?? true)
      // ライブラリが置く、読み上げから外した隠し入力欄は、数えない
      .filter((el) => el.getAttribute("aria-hidden") !== "true")
      .filter((el) => !nameOf(el))
      .map((el) => el.outerHTML.slice(0, 120));
  });
}

async function openDetail(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: /肉じゃが/ }).click();
  await expect(page.getByRole("heading", { name: "肉じゃが" })).toBeVisible();
}

const screens: { name: string; title: string; open: (page: Page) => Promise<void>; h1: string }[] = [
  { name: "一覧", title: "レシピの一覧", open: async (page) => { await page.goto("/"); await expect(page.getByRole("link", { name: /肉じゃが/ })).toBeVisible(); }, h1: "レシピ管理" },
  { name: "詳細", title: "レシピの詳細", open: openDetail, h1: "肉じゃが" },
  { name: "登録", title: "レシピの登録", open: async (page) => { await page.goto("/recipes/new"); await expect(page.getByLabel("レシピ名(必須)")).toBeVisible(); }, h1: "レシピの登録" },
  {
    name: "編集",
    title: "レシピの編集",
    open: async (page) => {
      await openDetail(page);
      await page.getByRole("link", { name: "編集" }).click();
      await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
    },
    h1: "レシピの編集",
  },
];

for (const screen of screens) {
  test(`${screen.name}: 操作できる部品に名前があり、見出し(h1)が1つで、タイトルが画面ごとに違う`, async ({ page }) => {
    await screen.open(page);
    expect(await unnamed(page)).toEqual([]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: screen.h1 })).toBeVisible();
    await expect(page).toHaveTitle(`${screen.title} | レシピ管理`);
  });
}

test("キーボードだけで、レシピを登録できる(フォーカスの枠も見える)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /肉じゃが/ })).toBeVisible();

  // 「新規登録」へ Tab で移り、Enter で開く
  const register = page.getByRole("link", { name: "新規登録" }).first();
  await register.focus();
  await expect(register).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "レシピの登録" })).toBeVisible();

  // レシピ名
  const name = page.getByLabel("レシピ名(必須)");
  await name.focus();
  await page.keyboard.type("キーボードで登録");
  await expectFocusRing(name);

  // カテゴリ(Enter で開き、↓ で選び、Enter で決める)
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "カテゴリ(必須)" })).toBeFocused();
  await expectFocusRing(page.getByRole("combobox", { name: "カテゴリ(必須)" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeHidden();

  // 材料と手順
  await page.getByLabel("材料1の名前").focus();
  await page.keyboard.type("たまご");
  await page.getByLabel("手順1", { exact: true }).focus();
  await page.keyboard.type("焼く");

  // 保存ボタンまで、Tab で進んで Enter
  await page.getByRole("button", { name: "保存" }).focus();
  await expectFocusRing(page.getByRole("button", { name: "保存" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "キーボードで登録" })).toBeVisible();
});

test("確認ダイアログ: 開くと「いいえ」にフォーカスが当たり、Esc で閉じる。閉じたらボタンへ戻る", async ({ page }) => {
  await openDetail(page);
  const remove = page.getByRole("button", { name: "削除" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "いいえ" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(remove).toBeFocused();
});

test("フォームの行を、キーボードだけで入れ替えられる。押したあとも、フォーカスが同じ行に残る", async ({ page }) => {
  await page.goto("/recipes/new");
  await page.getByRole("button", { name: "+ 材料を追加" }).click();
  await page.getByLabel("材料1の名前").fill("A");
  await page.getByLabel("材料2の名前").fill("B");

  const down = page.getByRole("button", { name: "材料1を1つ下へ" });
  await down.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("材料1の名前")).toHaveValue("B");
  await expect(page.getByLabel("材料2の名前")).toHaveValue("A");
  // 動かした行の「下へ」は、末尾に着いて押せなくなるので、「上へ」へフォーカスが移る
  await expect(page.getByRole("button", { name: "材料2を1つ上へ" })).toBeFocused();
});

/** フォーカスを受けた部品に、枠(outline か影)が出ている */
async function expectFocusRing(target: ReturnType<Page["locator"]>) {
  await expect(target).toBeFocused();
  const ring = await target.evaluate((el) => {
    const style = getComputedStyle(el);
    const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    const shadow = style.boxShadow !== "none";
    return outline || shadow;
  });
  expect(ring).toBe(true);
}
