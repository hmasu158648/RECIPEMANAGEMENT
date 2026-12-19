// 登録の画面で、入力途中に「戻る」を押したときの確認(docs/requirements/screens.md の5章)。

import { expect, test, type Page } from "@playwright/test";
import { resetRecipes } from "./helpers";

const confirmMessage = (page: Page) => page.getByText("入力した内容は保存されていません。このまま移動しますか?");

async function openRegister(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "新規登録" }).first().click();
  await expect(page.getByRole("heading", { name: "レシピの登録" })).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  await resetRecipes(request);
});

test("入力したあとに「戻る」を押すと確認が出る。[とどまる] なら、画面も URL も、そのまま", async ({ page }) => {
  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").fill("テスト");

  await page.evaluate(() => history.back());
  await expect(confirmMessage(page)).toBeVisible();

  await page.getByRole("button", { name: "とどまる" }).click();
  await expect(confirmMessage(page)).toBeHidden();
  await expect(page).toHaveURL(/\/recipes\/new$/);
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("テスト");

  // もう一度「戻る」を押すと、また確認が出る
  await page.evaluate(() => history.back());
  await expect(confirmMessage(page)).toBeVisible();
});

test("[移動する] を選ぶと、前の画面(一覧)へ移る", async ({ page }) => {
  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").fill("テスト");

  await page.evaluate(() => history.back());
  await page.getByRole("button", { name: "移動する" }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3101\/$/);
});

test("何も入力していないときは、確認なしで戻る", async ({ page }) => {
  await openRegister(page);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/127\.0\.0\.1:3101\/$/);
  await expect(confirmMessage(page)).toBeHidden();
});

test("[キャンセル] は、確認なしで一覧へ戻る", async ({ page }) => {
  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").fill("テスト");
  await page.getByRole("link", { name: "キャンセル" }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3101\/$/);
  await expect(confirmMessage(page)).toBeHidden();
});
