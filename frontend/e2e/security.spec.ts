// 悪意のある文字(XSS)への備え(docs/requirements/non-functional.md の7章)。
// HTML やスクリプトを入力に入れても、どの画面でも、ただの文字として表示され、実行されないことを確かめる。

import { expect, test, type Page } from "@playwright/test";
import { resetRecipes } from "./helpers";

// 実行されてしまうと、window.__attacked が付くか、alert の窓が出る
const SCRIPT = "<script>window.__attacked=1;alert(1)</script>";
const IMAGE = "<img src=x onerror=\"window.__attacked=1;alert(1)\">";

test("HTML やスクリプトを入れても、全画面で、ただの文字として表示され、実行されない", async ({ page, request }) => {
  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  async function expectNotAttacked(target: Page, where: string) {
    await target.waitForTimeout(200); // 画像の読み込みの失敗(onerror)が起きるなら、起きるまで待つ
    expect(await target.evaluate(() => "__attacked" in window), where).toBe(false);
    await expect(target.locator('img[src="x"]'), where).toHaveCount(0);
    expect(dialogs, where).toBe(0);
  }

  await resetRecipes(request);
  await page.goto("/recipes/new");

  // 登録(画面から入力する)
  await page.getByLabel("レシピ名(必須)").fill(IMAGE);
  await page.getByRole("combobox", { name: "カテゴリ(必須)" }).click();
  await page.getByRole("option", { name: /主菜/ }).click();
  await page.getByLabel("説明", { exact: true }).fill(IMAGE + SCRIPT);
  await page.getByLabel("材料1の名前").fill(SCRIPT);
  await page.getByLabel("手順1", { exact: true }).fill(SCRIPT + IMAGE);
  await page.getByRole("button", { name: "保存" }).click();

  // 詳細
  await expect(page.getByRole("heading", { level: 1 })).toContainText(IMAGE);
  await expect(page.getByText(IMAGE + SCRIPT, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: SCRIPT, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `1. ${SCRIPT}${IMAGE}`, exact: true })).toBeVisible();
  await expectNotAttacked(page, "詳細");
  const id = new URL(page.url()).searchParams.get("id");

  // 一覧、入力候補、検索の結果
  await page.goto("/");
  await expect(page.locator("ul.divide-y > li")).toContainText(IMAGE);
  await expectNotAttacked(page, "一覧");
  const input = page.getByRole("combobox", { name: "レシピ名・材料名で検索" });
  await input.fill("<");
  await expect(page.getByRole("option")).toHaveText([`${SCRIPT}(材料)`, IMAGE]);
  await expectNotAttacked(page, "入力候補");
  await input.fill(IMAGE);
  await page.getByRole("button", { name: "検索", exact: true }).click();
  await expect(page.getByText(`「${IMAGE}」で 1件`)).toBeVisible();
  await expectNotAttacked(page, "検索の結果");

  // 書き出し
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "書き出し", exact: true }).click();
  const text = await (await import("node:fs/promises")).readFile(await (await download).path(), "utf8");
  expect(JSON.parse(text)[0]).toMatchObject({ name: IMAGE, ingredients: [{ name: SCRIPT }] });
  await expectNotAttacked(page, "書き出し");

  // 編集、複製
  await page.goto(`/recipes/edit?id=${id}`);
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue(IMAGE);
  await expect(page.getByLabel("手順1", { exact: true })).toHaveValue(SCRIPT + IMAGE);
  await expectNotAttacked(page, "編集");
  await page.goto(`/recipes/new?from=${id}`);
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue(`${IMAGE}(コピー)`);
  await expectNotAttacked(page, "複製");

  // URL の番号に入れたとき
  await page.goto(`/recipes/detail?id=${encodeURIComponent(IMAGE)}`);
  await expect(page.getByText("レシピが見つかりません")).toBeVisible();
  await expectNotAttacked(page, "URL の番号");
});

test("この確かめ方で、攻撃が起きたことに気づける(わざと、HTML として埋め込んでみる)", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  await page.goto("/");
  await page.evaluate((html) => document.body.insertAdjacentHTML("beforeend", html), IMAGE);
  await expect.poll(() => page.evaluate(() => "__attacked" in window)).toBe(true);
  expect(dialogs).toBe(1);
});
