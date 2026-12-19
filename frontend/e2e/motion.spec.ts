// 画面の動き(アニメーション)。「動く設定」と「動きを減らす設定」の、両方で確かめる。
// 動いているかどうかは、GSAP が要素に書く opacity(透明度)を、ページを開く前から監視して調べる。
// 見た目の好み(速さ、心地よさ)は、人の目で確かめる。

import { expect, test, type Page } from "@playwright/test";
import { CATEGORY, createRecipes, resetRecipes } from "./helpers";

/** 透明度が 1 より小さくなった最小値を記録する(動いたかどうかの目印) */
const WATCH = `
  window.__minOpacity = 1;
  const watch = (target) => {
    const value = parseFloat(target.style && target.style.opacity);
    if (!Number.isNaN(value) && value < window.__minOpacity) window.__minOpacity = value;
  };
  new MutationObserver((records) => records.forEach((r) => watch(r.target)))
    .observe(document, { attributes: true, subtree: true, attributeFilter: ["style"] });
`;

const minOpacity = (page: Page) => page.evaluate(() => (window as unknown as { __minOpacity: number }).__minOpacity);
const resetMin = (page: Page) => page.evaluate(() => { (window as unknown as { __minOpacity: number }).__minOpacity = 1; });

test.beforeEach(async ({ request }) => {
  await resetRecipes(request);
  await createRecipes(request, [{ name: "肉じゃが", category: CATEGORY.主菜, ingredients: ["じゃがいも"] }]);
});

for (const mode of [
  { name: "動く設定", reducedMotion: "no-preference" as const, moves: true },
  { name: "動きを減らす設定", reducedMotion: "reduce" as const, moves: false },
]) {
  test.describe(mode.name, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: mode.reducedMotion });
      await page.addInitScript(WATCH);
    });

    // 動く設定では、動いた記録が残る。減らす設定では、残らない
    async function expectMoved(page: Page) {
      if (mode.moves) await expect.poll(() => minOpacity(page)).toBeLessThan(1);
      else {
        await page.waitForTimeout(800); // 動くとしたら、終わるはずの時間
        expect(await minOpacity(page)).toBe(1);
      }
    }

    test("画面を開くと、ふわっと現れる(減らす設定では、すぐ表示)", async ({ page }) => {
      await page.goto("/recipes/new");
      await expect(page.getByRole("heading", { name: "レシピの登録" })).toBeVisible();
      await expectMoved(page);
      // 動き終わったあとは、透明のまま残らない
      await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector("main > div")!).opacity)).toBe("1");
    });

    test("一覧の行が、順に現れる(減らす設定では、すぐ表示)", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("link", { name: /肉じゃが/ })).toBeVisible();
      await expectMoved(page);
    });

    test("行を消すと、縮んで消える(減らす設定では、すぐ消える)", async ({ page }) => {
      await page.goto("/recipes/new");
      await page.getByRole("button", { name: "+ 材料を追加" }).click();
      await expect(page.getByRole("button", { name: "材料2を削除" })).toBeVisible();
      await page.waitForTimeout(600); // 追加の動きが終わるのを待つ
      await resetMin(page);

      await page.getByRole("button", { name: "材料2を削除" }).click();
      await expect(page.getByRole("button", { name: "材料2を削除" })).toHaveCount(0);
      await expectMoved(page);
    });

    test("確認ダイアログが開閉できる。[いいえ] で閉じ、もう一度開ける", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("link", { name: /肉じゃが/ }).click();
      await expect(page.getByRole("heading", { name: "肉じゃが" })).toBeVisible();
      await page.waitForTimeout(600);
      await resetMin(page);

      const dialog = page.getByRole("dialog");
      for (let i = 0; i < 2; i++) {
        await page.getByRole("button", { name: "削除" }).click();
        await expect(dialog).toBeVisible();
        await expect(page.getByText("このレシピを削除しますか?")).toBeVisible();
        await page.getByRole("button", { name: "いいえ" }).click();
        await expect(dialog).toBeHidden();
      }
      await expectMoved(page);
    });

    test("入力の誤りが、欄ごとに出る(上の赤い警告の帯は、ここでは確かめない)", async ({ page }) => {
      await page.goto("/recipes/new");
      await expect(page.getByRole("heading", { name: "レシピの登録" })).toBeVisible();
      await page.waitForTimeout(600);
      await resetMin(page);

      await page.getByRole("button", { name: "保存" }).click();
      await expect(page.locator("[aria-invalid=true]").first()).toBeVisible();
      await expect(page.getByText("レシピ名を入力してください")).toBeVisible();
      await expectMoved(page); // 赤い文字が、ふわっと現れる(減らす設定では、すぐ表示)
    });
  });
}
