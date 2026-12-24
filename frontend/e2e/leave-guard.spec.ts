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

test("入力したあとに再読み込みすると、ブラウザの確認が出る。やめると、入力が残る", async ({ page }) => {
  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").click();
  await page.keyboard.type("test");
  const dialog = page.waitForEvent("dialog");
  await page.evaluate(() => setTimeout(() => location.reload(), 0));
  const shown = await dialog;
  expect(shown.type()).toBe("beforeunload");
  await shown.dismiss();
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("test");
});

test("タブを閉じるときも、入力したあとだけ、ブラウザの確認が出る", async ({ page, context }) => {
  // 何も入力していなければ、そのまま閉じる
  const untouched = await context.newPage();
  await openRegister(untouched);
  await untouched.getByLabel("レシピ名(必須)").click();
  const closed = untouched.waitForEvent("close");
  await untouched.close({ runBeforeUnload: true });
  await closed;

  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").click();
  await page.keyboard.type("test");
  const dialog = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const shown = await dialog;
  expect(shown.type()).toBe("beforeunload");
  await shown.dismiss();
});

test("保存に成功したあとは、「戻る」でも再読み込みでも、確認が出ない", async ({ page }) => {
  await openRegister(page);
  await page.getByLabel("レシピ名(必須)").fill("保存した料理");
  await page.getByRole("combobox", { name: "カテゴリ(必須)" }).click();
  await page.getByRole("option", { name: /主菜/ }).click();
  await page.getByLabel("材料1の名前").fill("材料");
  await page.getByLabel("手順1", { exact: true }).fill("手順");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "保存した料理" })).toBeVisible();

  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.accept();
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "保存した料理" })).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page).not.toHaveURL(/detail/);
  await expect(confirmMessage(page)).toBeHidden();
  expect(dialogs).toBe(0);
});
